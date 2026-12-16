"""Pruebas con un sismo SINTÉTICO (no son datos del 10 de agosto)."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from sismoalerta import sintetico as S, simulacion
from sismoalerta.detector import Detector
from sismoalerta.asociador import Asociador, localizar, magnitud_pd
from sismoalerta.tiempos import distancia_grados

T0 = 1_786_000_000.0
EST = S.red_sintetica(n=20, semilla=3)
SISMO = (T0 + 40.0, 4.93, -76.17, 90.0, 5.6)   # fuera de los nodos de la malla


def _senales(sismo, dur=150.0, spikes=False):
    sen = {k: S.senal(v, sismo, T0, dur, semilla=i) for i, (k, v) in enumerate(EST.items())}
    if spikes:   # golpes y fallos en 2 estaciones aisladas
        x = sen["SY.S03"]; x[6000:6020] += 5e-4
        x = sen["SY.S11"]; x[9000:9030] += 3e-4
    return sen


def test_localiza_y_estima_magnitud():
    hist = simulacion.correr(EST, _senales(SISMO), T0, latencia_s=0.6)
    assert hist, "no se declaró el sismo"
    primero, ultimo = hist[0], hist[-1]
    err_km = float(distancia_grados(SISMO[1], SISMO[2], ultimo["lat"], ultimo["lon"])) * 111.19
    assert err_km < 25, err_km
    assert abs(ultimo["prof_km"] - 100) <= 40
    assert abs(ultimo["magnitud"] - SISMO[4]) < 0.6, ultimo["magnitud"]
    assert primero["n_estaciones"] >= 4
    # la alerta debe salir antes de que la onda S llegue a Pereira
    assert primero["segundos_hasta_onda_s"]["Pereira"] > 0


def test_sin_falsas_alarmas_con_ruido_y_golpes():
    hist = simulacion.correr(EST, _senales(None, dur=300.0, spikes=True), T0)
    assert hist == []


def test_estado_entre_paquetes_igual_a_procesar_todo_junto():
    x = S.senal(EST["SY.S00"], SISMO, T0, 120.0)
    a, b = Detector({"SY.S00": EST["SY.S00"]}), Detector({"SY.S00": EST["SY.S00"]})
    d1 = a.procesar("SY.S00", T0, 100.0, x)
    d2 = []
    for i in range(0, x.size, 37):            # paquetes de tamaño irregular
        d2 += b.procesar("SY.S00", T0 + i / 100.0, 100.0, x[i:i + 37])
    t1 = [d.tiempo for d in d1]; t2 = sorted({d.tiempo for d in d2})
    assert t1 == t2 and len(t1) >= 1          # la onda S puede dar una segunda detección; el asociador la absorbe
    p2 = [d for d in d2 if d.tiempo == t1[0]][-1]
    assert abs(d1[0].pd - p2.pd) / d1[0].pd < 1e-6


def test_magnitud_pd_inversa():
    for m in (4.5, 5.5, 6.5):
        assert abs(magnitud_pd(S.pd_teorico(m, 150), 150) - m) < 1e-9


def test_sin_falsa_alarma_por_rampa_inicial():
    """remove_response aplica una rampa (taper) al inicio de la señal; no debe causar alertas."""
    from obspy import Trace
    sen = {}
    for k, x in _senales(SISMO).items():
        tr = Trace(x.copy()); tr.stats.sampling_rate = 100.0; tr.taper(0.05); sen[k] = tr.data
    hist = simulacion.correr(EST, sen, T0, latencia_s=0.6)
    assert hist and all(h["declarado_en"] > SISMO[0] for h in hist)


def test_falsa_alarma_no_bloquea_el_sismo_real():
    """Cuatro estaciones con un pulso coherente 60 s antes del sismo: aunque se declare, el real debe salir."""
    from sismoalerta.tiempos import tiempo_p, distancia_grados as dg
    sen = _senales(SISMO, dur=200.0)
    falso = (T0 + 40.0 - 60.0, 5.6, -75.2, 15.0)
    for k in list(EST)[:4]:
        la, lo = EST[k]; t = falso[0] + float(tiempo_p(15.0, float(dg(falso[1], falso[2], la, lo))))
        i = int((t - T0) * 100); sen[k][i:i + 300] += 3e-5 * np.sin(np.arange(300) / 3)
    hist = simulacion.correr(EST, sen, T0, latencia_s=0.6)
    reales = [h for h in hist if float(dg(SISMO[1], SISMO[2], h["lat"], h["lon"])) * 111.19 < 30]
    assert reales and reales[0]["declarado_en"] - SISMO[0] < 25


def test_red_densa_con_ruido_impulsivo_sin_falsas_alarmas():
    """~150 estaciones, ruido cultural frecuente y rampa inicial, como los datos reales del 10 de agosto."""
    from escenario_denso import escenario
    from sismoalerta.tiempos import distancia_grados as dg
    est, sen, T0d, sis = escenario(semilla=13)
    hist = simulacion.correr(est, sen, T0d, latencia_s=0.6)
    eventos = {}
    for h in hist: eventos.setdefault(h["id"], []).append(h)
    reales = [v for v in eventos.values() if float(dg(sis[1], sis[2], v[-1]["lat"], v[-1]["lon"])) * 111.19 < 50]
    falsas = [v for v in eventos.values() if v not in reales and not v[-1]["cancelado"]]
    assert len(reales) == 1 and not falsas
    assert reales[0][0]["declarado_en"] - sis[0] < 22


def test_preliminar_espera_un_segundo_de_senal_aunque_haya_latencia():
    """Con mucha latencia, la alerta preliminar no puede salir antes de tener 1 s de señal tras la onda P."""
    from sismoalerta.detector import Detector
    from sismoalerta.asociador import Asociador
    from sismoalerta import config as C
    from sismoalerta.tiempos import tiempo_p, distancia_grados as dg
    est = {"SY.CERCA": (4.93, -76.17)}
    sis = (T0 + 40.0, 4.93, -76.17, 20.0, 7.0)
    x = S.senal(est["SY.CERCA"], sis, T0, 80.0)
    det, asoc = Detector(est), Asociador(est)
    tp = sis[0] + float(tiempo_p(20.0, 0.0))
    for i in range(0, x.size, 100):
        t0 = T0 + i / 100
        for s in asoc.agregar(det.procesar("SY.CERCA", t0, 100.0, x[i:i + 100]), t0 + 1.0 + 5.0, activas=est):
            if s.preliminar:
                assert s.detecciones[0].t_datos - s.detecciones[0].tiempo >= C.PRELIM_DATOS_S
                return
    assert False, "no hubo alerta preliminar"


def test_presupuesto_corto_no_retrasa_el_sismo(monkeypatch):
    """Si la CPU es lenta y el presupuesto por ciclo se agota, el sismo que empieza debe evaluarse primero."""
    from escenario_denso import escenario
    from sismoalerta import config as C
    monkeypatch.setattr(C, "PRESUPUESTO_CICLO_S", 0.005)
    est, sen, T0d, sis = escenario(semilla=11)
    hist = [h for h in simulacion.correr(est, sen, T0d, latencia_s=0.6) if not h["preliminar"]]
    assert hist and hist[0]["declarado_en"] - sis[0] < 22 and not hist[0]["cancelado"]

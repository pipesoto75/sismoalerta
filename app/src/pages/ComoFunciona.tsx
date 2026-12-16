import { Icon, type NombreIcono } from "../components/Icon";
import { Aparecer, Encabezado, NumeroAnimado, Tarjeta } from "../components/ui";

const FLUJO: { n: string; icono: NombreIcono; titulo: string; servicio: string; txt: string; dato: string }[] = [
  { n: "01", icono: "estacion", titulo: "137 estaciones", servicio: "SGC · EarthScope · SeedLink", txt: "Sismómetros y acelerógrafos de todo el país envían su señal en paquetes miniSEED, 100 muestras por segundo.", dato: "≈ 1 paquete/s por estación" },
  { n: "02", icono: "onda", titulo: "Ingesta", servicio: "Amazon Kinesis Data Streams", txt: "Un flujo ordenado por estación recibe todos los paquetes. Lo que entra queda guardado 24 h para repetirlo.", dato: "1 shard · ~140 registros/s" },
  { n: "03", icono: "chip", titulo: "Detector", servicio: "AWS Fargate · Python + ObsPy", txt: "Cinco veces por segundo: filtra, dispara con STA/LTA, mide Pd y τc, localiza y decide. Un solo contenedor, 1 vCPU.", dato: "ciclo típico 0,2 s" },
  { n: "04", icono: "rayo", titulo: "Ruta directa", servicio: "API Gateway WebSocket", txt: "El detector escribe directo en cada conexión abierta. Es el camino rápido: sin colas intermedias.", dato: "< 0,1 s al teléfono" },
  { n: "05", icono: "servidor", titulo: "Respaldo y catálogo", servicio: "EventBridge · Lambda · DynamoDB", txt: "La misma alerta sale por un segundo camino y queda en un catálogo. El teléfono descarta el duplicado.", dato: "id:versión sin repetir" },
  { n: "06", icono: "telefono", titulo: "Su teléfono", servicio: "Esta página", txt: "Valida el mensaje, corrige su reloj con el del servidor y lleva la cuenta regresiva con sirena, vibración y voz.", dato: "sin instalar nada" },
];

const PRESUPUESTO = [
  { t: 13.1, txt: "La onda P sube 116 km y llega a la estación más cercana", tipo: "fisica" },
  { t: 1.0, txt: "Un segundo de señal para medir Pd y τc", tipo: "senal" },
  { t: 2.0, txt: "Transmisión de los paquetes y procesamiento en la nube", tipo: "nube" },
  { t: 0.1, txt: "Del detector a su teléfono", tipo: "entrega" },
];

export default function ComoFunciona() {
  const total = PRESUPUESTO.reduce((a, b) => a + b.t, 0);
  return (
    <>
      <section className="container-x pb-6 pt-10 md:pt-14">
        <Aparecer>
          <p className="eyebrow">Arquitectura en AWS</p>
          <h1 className="h-hero mt-4 max-w-4xl">De la roca a su bolsillo en menos de un segundo.</h1>
          <p className="muted mt-5 max-w-3xl text-[18px]">
            Un sismo produce dos ondas principales. La onda P es rápida y suave; la onda S llega después y es la que derrumba.
            Toda la idea es detectar la P, decidir en un instante y avisar antes de la S.
          </p>
        </Aparecer>
      </section>

      {/* Flujo */}
      <section className="container-x py-12">
        <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FLUJO.map((f, i) => (
            <Aparecer key={f.n} retraso={i * 0.05}>
              <li className="h-full list-none">
                <Tarjeta className="h-full">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-hueso/15 text-magma"><Icon nombre={f.icono} /></span>
                    <span className="font-mono text-[13px] text-hueso/40">{f.n}</span>
                  </div>
                  <h3 className="mt-4 text-[22px]">{f.titulo}</h3>
                  <p className="eyebrow-onda mt-1 normal-case tracking-[0.06em]">{f.servicio}</p>
                  <p className="muted mt-3 text-[15px]">{f.txt}</p>
                  <p className="mt-4 border-t border-hueso/10 pt-3 font-mono text-[13px] text-hueso/70">{f.dato}</p>
                </Tarjeta>
              </li>
            </Aparecer>
          ))}
        </ol>
      </section>

      {/* Presupuesto de tiempo */}
      <section className="container-x py-12">
        <Encabezado eyebrow="El presupuesto de tiempo" titulo={<>¿En qué se van los <NumeroAnimado valor={total} decimales={1} /> segundos?</>}>
          Medido en la nube el 16 de diciembre con la réplica del 10 de agosto. La parte más grande es física: nadie puede hacer
          que la onda P llegue antes a la estación. Lo demás es ingeniería, y ahí es donde se gana.
        </Encabezado>
        <div className="card mt-8">
          <div className="flex h-12 w-full overflow-hidden rounded-md" role="img" aria-label="Barra con el reparto de los 16,2 segundos">
            {PRESUPUESTO.map((p) => (
              <div key={p.txt} style={{ width: `${(p.t / total) * 100}%` }}
                className={`h-full border-r-2 border-noche last:border-r-0 ${p.tipo === "fisica" ? "bg-hueso/20" : p.tipo === "senal" ? "bg-onda" : p.tipo === "nube" ? "bg-magma" : "bg-hueso"}`} />
            ))}
          </div>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PRESUPUESTO.map((p) => (
              <li key={p.txt} className="flex gap-3">
                <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-sm ${p.tipo === "fisica" ? "bg-hueso/20" : p.tipo === "senal" ? "bg-onda" : p.tipo === "nube" ? "bg-magma" : "bg-hueso"}`} />
                <span><span className="dato text-[20px]">{p.t.toLocaleString("es-CO")} s</span><span className="muted block text-[14px]">{p.txt}</span></span>
              </li>
            ))}
          </ul>
          <p className="muted mt-6 border-t border-hueso/10 pt-4 text-[14px]">
            En esta réplica cada estación envía paquetes de 1 s. En la red real, muchas tardan 3–4 s en llenar un paquete y el aviso
            en Pereira bajaría a unos 10 s. Pedir paquetes cortos es la mejora más barata: el límite físico es 14,8 s.
          </p>
        </div>
      </section>

      {/* Algoritmos */}
      <section className="container-x py-12">
        <Encabezado eyebrow="Sismología en tiempo real" titulo="Tres preguntas en tres segundos" />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { q: "¿Es un sismo?", a: "STA/LTA", d: "Compara la energía del último medio segundo con la de los últimos 10. Si salta más de 4 veces, la estación «dispara». Hay estado entre paquetes y un calentamiento de 30 s." },
            { q: "¿Qué tan fuerte?", a: "Pd y τc", d: "Pd es el desplazamiento máximo en los primeros segundos de la onda P; τc, su periodo. Los sismos grandes empiezan con más amplitud y más lento (Wu y Zhao 2006, Kanamori 2005)." },
            { q: "¿Dónde?", a: "Búsqueda en malla", d: "Prueba miles de epicentros y seis profundidades hasta encontrar el que mejor explica los tiempos de llegada. La cuenta usa toda la región compatible, no solo el mejor punto." },
          ].map((x, i) => (
            <Aparecer key={x.q} retraso={i * 0.06}>
              <Tarjeta className="h-full">
                <p className="eyebrow">{x.a}</p>
                <h3 className="mt-3 text-[24px]">{x.q}</h3>
                <p className="muted mt-3 text-[15px]">{x.d}</p>
              </Tarjeta>
            </Aparecer>
          ))}
        </div>
      </section>

      {/* Defensas */}
      <section className="container-x py-12">
        <Encabezado eyebrow="Cero falsas alarmas" titulo="Seis defensas antes de asustar a una ciudad">
          Una falsa alarma destruye la confianza. Con los datos reales, la primera versión del sistema dio 17. Hoy da cero.
        </Encabezado>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {[
            ["Cinco estaciones coherentes", "Una sola estación solo puede lanzar una alerta preliminar, y únicamente si su señal es enorme y de baja frecuencia."],
            ["Tiempos que encajan", "Los tiempos de llegada deben explicarse con un solo hipocentro con error medio menor a 1 s."],
            ["Las vecinas también lo sienten", "Si la onda ya debió llegar a las estaciones cercanas, al menos el 60 % debe haberla detectado."],
            ["Magnitudes que coinciden", "Cada estación estima la magnitud; si se contradicen (dispersión mayor a 0,7), es ruido."],
            ["La coda no es otro sismo", "Las detecciones de la onda S y de la coda de un sismo fuerte se asignan a ese sismo y no crean fantasmas."],
            ["Cancelación automática", "Si la red no confirma una preliminar en 8 s, o las vecinas callan, la alerta se retira y se avisa."],
          ].map(([t, d], i) => (
            <Aparecer key={t} retraso={i * 0.04}>
              <li className="flex h-full gap-4 rounded-md border border-hueso/10 p-5">
                <Icon nombre="escudo" className="mt-0.5 h-6 w-6 shrink-0 text-onda" />
                <span><span className="block font-semibold">{t}</span><span className="muted mt-1 block text-[15px]">{d}</span></span>
              </li>
            </Aparecer>
          ))}
        </ul>
      </section>

      {/* Lecciones */}
      <section className="container-x py-12">
        <Encabezado eyebrow="Bitácora de ingeniería" titulo="Lo que la nube nos enseñó en una noche">
          Pasar de la simulación local a AWS destapó cuatro fallas que ninguna prueba local mostraba. Todas quedaron corregidas y
          con su prueba automática.
        </Encabezado>
        <ol className="mt-8 space-y-3">
          {[
            ["El reloj equivocado", "El detector usaba la hora del reloj. Con atraso, creía que las estaciones «debían» haber sentido una onda cuyos datos aún no llegaban, y canceló el sismo real. Ahora razona con la hora de los datos."],
            ["Ciclos de 18 segundos", "Durante la coda del M7, las estaciones volvían a disparar sin parar. El asociador se ahogó. Ahora tiene límites y un presupuesto de 0,25 s por ciclo."],
            ["Un NaN perdió la preliminar", "La alerta de una estación no tiene profundidad y su valor vacío no era JSON válido. Ahora cada canal falla por separado."],
            ["Una cuenta demasiado optimista", "Con 8 estaciones prometió 13,2 s cuando quedaban 9,6. Ahora usa la región de confianza de la localización: nunca promete de más."],
          ].map(([t, d], i) => (
            <Aparecer key={t} retraso={i * 0.04}>
              <li className="grid gap-2 rounded-md border border-hueso/10 p-5 sm:grid-cols-[48px_1fr]">
                <span className="dato text-[22px] text-magma">0{i + 1}</span>
                <span><span className="block text-[18px] font-semibold">{t}</span><span className="muted mt-1 block text-[15px]">{d}</span></span>
              </li>
            </Aparecer>
          ))}
        </ol>
      </section>

      {/* Costos */}
      <section className="container-x py-12">
        <Encabezado eyebrow="Costo mensual estimado" titulo="Una alerta sísmica cuesta menos que un plan de celular" />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { n: "Prototipo", v: 44, d: "137 estaciones, un detector, la demo de la charla." },
            { n: "Piloto Eje Cafetero", v: 116, d: "Detector redundante en dos zonas, retención de datos y monitoreo." },
            { n: "Escala nacional", v: 292, d: "Toda la red, varias regiones de AWS y difusión masiva." },
          ].map((c, i) => (
            <Aparecer key={c.n} retraso={i * 0.06}>
              <Tarjeta className="h-full">
                <p className="label">{c.n}</p>
                <p className="mt-3"><span className="dato text-[44px]">≈ <NumeroAnimado valor={c.v} /></span><span className="muted ml-2">USD/mes</span></p>
                <p className="muted mt-3 text-[15px]">{c.d}</p>
              </Tarjeta>
            </Aparecer>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-2">
          {["Python 3.12", "ObsPy", "NumPy", "AWS CDK", "Kinesis", "Fargate", "API Gateway WebSocket", "EventBridge", "Lambda", "DynamoDB", "CloudWatch", "React", "Tailwind"].map((t) => (
            <span key={t} className="tag">{t}</span>
          ))}
        </div>
      </section>
    </>
  );
}

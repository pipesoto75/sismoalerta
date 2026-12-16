/**
 * Estima la diferencia entre el reloj del servidor y el de este dispositivo con los latidos (cada 5 s).
 * Usa la mediana de las últimas muestras: un latido que llega tarde por la red no mueve la estimación.
 * La cuenta regresiva se calcula con la hora del servidor, así un celular con el reloj desfasado
 * igual muestra la cuenta correcta.
 */
export class Reloj {
  private muestras: number[] = [];
  constructor(private readonly maxMuestras = 12) {}

  registrar(horaServidor: number, horaLocal = Date.now() / 1000) {
    this.muestras.push(horaServidor - horaLocal);
    if (this.muestras.length > this.maxMuestras) this.muestras.shift();
  }

  get desfase(): number {
    if (!this.muestras.length) return 0;
    const o = [...this.muestras].sort((a, b) => a - b);
    const m = o.length >> 1;
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
  }

  get sincronizado() {
    return this.muestras.length > 0;
  }

  ahora(horaLocal = Date.now() / 1000) {
    return horaLocal + this.desfase;
  }
}

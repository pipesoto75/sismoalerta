import type { ReactNode } from "react";
import { Aparecer } from "../components/ui";

const ACTUALIZADA = "17 de diciembre de 2026 (versión 4)";

function Bloque({ n, titulo, children }: { n: string; titulo: string; children: ReactNode }) {
  return (
    <Aparecer className="border-t border-hueso/10 py-8" key={n}>
      <div>
        <h2 className="text-[22px]">{titulo}</h2>
        <div className="mt-3 space-y-3 text-[16px] leading-relaxed text-hueso/75 [&_strong]:text-hueso">{children}</div>
      </div>
    </Aparecer>
  );
}

export default function Privacidad() {
  return (
    <article className="container-x max-w-4xl pb-10 pt-10 md:pt-14">
      <Aparecer>
        <p className="eyebrow">Política de privacidad</p>
        <h1 className="h-section mt-2">Qué datos usa SismoAlerta</h1>
        <p className="muted mt-4 text-[18px]">
          SismoAlerta es un prototipo académico. No pide registro, no usa cookies de seguimiento ni analítica de terceros, y
          no guarda su nombre, su correo ni su número de teléfono. Esta página explica, sin letra pequeña, qué datos se
          usan y para qué.
        </p>
        <p className="mt-4 font-mono text-[13px] text-hueso/55">Última actualización: {ACTUALIZADA}</p>
      </Aparecer>

      <div className="mt-10">
        <Bloque n="01" titulo="Quién es el responsable">
          <p>
            <strong>Andrés Felipe Soto Valencia</strong>, estudiante de Ingeniería de Sistemas y Computación de la Universidad
            Tecnológica de Pereira y miembro del AWS Student Builder Group UTP. Contacto: andresfelipe.soto@utp.edu.co.
          </p>
          <p>El tratamiento sigue la Ley 1581 de 2012 de protección de datos personales de Colombia.</p>
        </Bloque>

        <Bloque n="02" titulo="Su ubicación, paso a paso">
          <p>
            Al abrir la página, su navegador le pregunta si permite la ubicación. SismoAlerta no le hace ninguna otra pregunta:
            <strong> si la permite</strong>, la usa para dos cosas y nada más:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li><strong>Calcular su cuenta regresiva</strong> para el punto donde está, en su propio teléfono. Para esto se guarda en el teléfono redondeada a unos 100 metros.</li>
            <li><strong>Mostrar un punto aproximado en el panel del presentador</strong> durante la charla, ajustado a una rejilla de unos 5 kilómetros (no permite ubicar una casa), para ver en vivo hasta dónde llega la alerta. Sin nombre ni número; se borra en 3 horas.</li>
          </ul>
          <p>
            Si no la permite, todo funciona igual con una ciudad. Puede quitar el permiso cuando quiera desde la configuración del
            navegador, borrar la ubicación en Ajustes o desactivar solo «Aparecer en el mapa del presentador».
          </p>
        </Bloque>

        <Bloque n="03" titulo="Lo que se queda en su teléfono">
          <p>
            Sus preferencias (ciudad, sonido, vibración, voz), la lista de su mochila de emergencia y, si el navegador la
            permite, su ubicación redondeada a unos 100 metros. Todo se guarda en el almacenamiento local de su navegador y nunca sale
            de ahí por sí solo. Puede borrarlo en Ajustes o limpiando los datos del sitio.
          </p>
        </Bloque>

        <Bloque n="04" titulo="Lo que llega al servidor">
          <p>Para entregar las alertas, su navegador mantiene una conexión abierta con el servidor en AWS. Mientras está conectada, envía un reporte corto con:</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>un identificador de conexión que crea AWS y que cambia cada vez que abre la página;</li>
            <li>el tipo de dispositivo (celular, tableta o computador) y el nombre del navegador, sin versión ni modelo;</li>
            <li>la ciudad elegida para la cuenta regresiva y si el sonido está activo;</li>
            <li>la última alerta recibida, cuánto tardó en llegar y cuántos segundos mostró;</li>
            <li><strong>si su navegador permite la ubicación</strong> (y usted no desactiva «Aparecer en el mapa del presentador» en Ajustes): su ubicación ajustada a una rejilla de unos 5 kilómetros. El servidor vuelve a redondearla así, aunque le llegue más precisa.</li>
          </ul>
          <p>No se envía su dirección IP como dato del reporte, ni su nombre, ni nada que permita identificarlo directamente.</p>
        </Bloque>

        <Bloque n="05" titulo="Para qué se usa">
          <p>
            Solo para dos cosas: <strong>entregarle las alertas</strong> (reales, de prueba o simulacros del presentador) y
            <strong> mostrar en vivo, durante la charla «30 segundos»</strong>, cuántos teléfonos recibieron la alerta, en
            cuánto tiempo y en qué zonas. El panel solo lo ve
            el presentador, protegido con una clave. No se vende, no se comparte y no se usa para publicidad.
          </p>
        </Bloque>

        <Bloque n="06" titulo="Cuánto tiempo se guarda">
          <p>
            Cada registro de conexión <strong>se borra automáticamente 3 horas después</strong> de que abrió la página, y antes
            si cierra la pestaña. Los registros técnicos del servidor (sin ubicación) se conservan como máximo 7 días para
            diagnosticar fallas.
          </p>
        </Bloque>

        <Bloque n="06b" titulo="Notificaciones">
          <p>
            Si permite las notificaciones, su navegador entrega una dirección de su servicio de avisos (de Google, Mozilla
            o Apple) y dos claves para cifrar el mensaje. SismoAlerta guarda solo eso y la magnitud mínima que usted eligió,
            sin su nombre ni su ubicación, para avisarle de una alerta, de un simulacro de la charla o de un sismo nuevo del
            catálogo del SGC con la app cerrada. La distancia que muestra el aviso la calcula su teléfono. Se borra sola a los 60 días, o
            cuando usted las desactiva en Ajustes o en la configuración del navegador.
          </p>
        </Bloque>

        <Bloque n="07" titulo="Dónde están los datos">
          <p>
            En Amazon Web Services, región us-east-2 (Ohio, Estados Unidos), cifrados en reposo y en tránsito (HTTPS y WSS).
            Al usar la página acepta esta transferencia internacional, necesaria para que el sistema funcione.
          </p>
          <p>
            Algunas consultas las hace su navegador directamente a servicios públicos: la pestaña «Sismos» al Servicio
            Geológico Colombiano (imagen del mecanismo focal, xylon.sgc.gov.co) y al USGS (earthquake.usgs.gov), y el
            sismograma en vivo de una estación a EarthScope (service.earthscope.org). Esos servidores ven la dirección IP de
            su conexión, igual que si usted visitara sus páginas; SismoAlerta no les envía su ubicación ni ningún otro dato.
          </p>
        </Bloque>

        <Bloque n="08" titulo="Sus derechos">
          <p>
            Puede conocer, actualizar, rectificar y suprimir sus datos, y revocar la autorización. En la práctica: desactive
            «Aparecer en el mapa» o borre su ubicación en Ajustes y el dato deja de enviarse; cierre la página y su registro
            se borra. Para cualquier solicitud, escriba al correo de contacto.
          </p>
        </Bloque>

        <Bloque n="09" titulo="Condiciones de uso">
          <p>
            SismoAlerta <strong>no es un sistema oficial</strong> y puede fallar: depende de su conexión a internet, de que la
            página esté abierta y de la red de estaciones. La información oficial sobre sismos es la del Servicio Geológico
            Colombiano (SGC) y la Unidad Nacional para la Gestión del Riesgo de Desastres (UNGRD). En una emergencia, llame al 123.
          </p>
        </Bloque>
      </div>
    </article>
  );
}

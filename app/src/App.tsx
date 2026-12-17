import { lazy, Suspense } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { SismoAlertaProvider } from "./hooks/SismoAlerta";
import { Layout } from "./components/Layout";
import Monitor from "./pages/Monitor";
import Ajustes from "./pages/Ajustes";
// el monitor carga primero; el resto de páginas se descarga al abrirlas (el celular arranca más rápido)
const SimuladorPagina = lazy(() => import("./pages/SimuladorPagina"));
const Sismos = lazy(() => import("./pages/Sismos"));
const DiezAgosto = lazy(() => import("./pages/DiezAgosto"));
const ComoFunciona = lazy(() => import("./pages/ComoFunciona"));
const QueHacer = lazy(() => import("./pages/QueHacer"));
const Charla = lazy(() => import("./pages/Charla"));
const Admin = lazy(() => import("./pages/Admin"));
const Privacidad = lazy(() => import("./pages/Privacidad"));

function Cargando() {
  return <div className="flex min-h-[50vh] items-center justify-center text-[14px] text-hueso/50" role="status">Cargando…</div>;
}

function NoEncontrada() {
  return (
    <section className="container-x py-24 text-center">
      <p className="eyebrow">Error 404</p>
      <h1 className="h-section mt-3">Esta página no existe</h1>
      <Link to="/" className="btn mt-8">Volver al inicio</Link>
    </section>
  );
}

export default function App() {
  return (
    <SismoAlertaProvider>
      <Layout>
        <Suspense fallback={<Cargando />}>
        <Routes>
          <Route path="/" element={<Monitor />} />
          <Route path="/simulador" element={<SimuladorPagina />} />
          <Route path="/sismos" element={<Sismos />} />
          <Route path="/10-de-agosto" element={<DiezAgosto />} />
          <Route path="/como-funciona" element={<ComoFunciona />} />
          <Route path="/que-hacer" element={<QueHacer />} />
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="/charla" element={<Charla />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/privacidad" element={<Privacidad />} />
          <Route path="*" element={<NoEncontrada />} />
        </Routes>
        </Suspense>
      </Layout>
    </SismoAlertaProvider>
  );
}

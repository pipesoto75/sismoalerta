import { Link, Route, Routes } from "react-router-dom";
import { SismoAlertaProvider } from "./hooks/SismoAlerta";
import { Layout } from "./components/Layout";
import Monitor from "./pages/Monitor";
import SimuladorPagina from "./pages/SimuladorPagina";
import DiezAgosto from "./pages/DiezAgosto";
import ComoFunciona from "./pages/ComoFunciona";
import QueHacer from "./pages/QueHacer";
import Ajustes from "./pages/Ajustes";
import Charla from "./pages/Charla";
import Admin from "./pages/Admin";
import Privacidad from "./pages/Privacidad";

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
        <Routes>
          <Route path="/" element={<Monitor />} />
          <Route path="/simulador" element={<SimuladorPagina />} />
          <Route path="/10-de-agosto" element={<DiezAgosto />} />
          <Route path="/como-funciona" element={<ComoFunciona />} />
          <Route path="/que-hacer" element={<QueHacer />} />
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="/charla" element={<Charla />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/privacidad" element={<Privacidad />} />
          <Route path="*" element={<NoEncontrada />} />
        </Routes>
      </Layout>
    </SismoAlertaProvider>
  );
}

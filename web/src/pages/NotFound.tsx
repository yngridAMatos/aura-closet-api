import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <main className="max-w-3xl mx-auto px-6 py-20 text-center">
      <h1 className="text-2xl font-light tracking-widest uppercase mb-4">Página não encontrada</h1>
      <p className="text-sm text-gray-600 mb-8">O endereço que você abriu não existe ou foi alterado.</p>
      <Link to="/" className="bg-black text-white text-xs uppercase tracking-widest px-5 py-3 hover:bg-[#b76e79] transition-colors">
        Ir para a vitrine
      </Link>
    </main>
  );
}

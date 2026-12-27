import { useState } from 'react';
import { Link } from 'react-router-dom';
import {type Product} from '../types.ts';

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product, selectedSize: string) => void;
}

function ProductCard( { product, onAddToCart }: ProductCardProps) {
  const [selectedSize, setSelectedSize] = useState(product.tamanhos[0] || "M");
  const temUltimas = product.ultimasUnidades !== undefined;
  const restam = product.ultimasUnidades?.[selectedSize];
   return (
    <div className="group flex flex-col">
      <Link to={`/produto/${product.id}.html`} aria-label={`Ver detalhes de ${product.nome}`}>
        <div className="relative aspect-3/4 bg-gray-50 overflow-hidden mb-4">
          <img
            src={product.imagem}
            alt={product.nome}
            className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-500"
          />
          {temUltimas && (
            <span className="absolute top-3 left-3 bg-[#8c4a56] text-white text-[10px] px-2 py-1 tracking-widest uppercase font-semibold">
              Últimas unidades
            </span>
          )}
          <span className="absolute top-3 right-3 bg-white/90 backdrop-blur-sm text-[10px] px-2 py-1 tracking-widest uppercase text-[#b76e79] font-semibold border border-[#b76e79]/20">
            {product.categoria}
          </span>
        </div>
      </Link>
      <h3 className="text-sm font-medium tracking-wide mb-1">
        <Link to={`/produto/${product.id}.html`} className="hover:text-[#8c4a56] transition-colors">
          {product.nome}
        </Link>
      </h3>
      <p className="text-xs text-gray-500 mb-2 line-clamp-1">{product.descricao}</p>

      <div className="flex items-center gap-2 mb-3">
        <span className="text-[10px] uppercase text-gray-600 tracking-wider">Tam:</span>
        <div className="flex gap-1">
          {product.tamanhos.map((tam) => (
            <button
              key={tam}
              onClick={() => setSelectedSize(tam)}
              className={`w-7 h-7 text-xs border transition-all cursor-pointer ${
                selectedSize === tam
                  ? 'border-black bg-black text-white'
                  : 'border-gray-200 text-gray-700 hover:border-black'
              }`}
            >
              {tam}
            </button>
          ))}
        </div>
      </div>

      {restam !== undefined && (
        <p role="status" className="text-xs font-medium text-[#8c4a56] mb-2">
          {restam === 1 ? "Última unidade neste tamanho" : `Restam só ${restam} unidades neste tamanho`}
        </p>
      )}

      <span className="text-sm font-semibold text-black tracking-wide">
        R$ {product.preco.toFixed(2)}
      </span>
      <button 
        onClick={() => onAddToCart(product, selectedSize)}
        className="bg-black text-white text-xs uppercase tracking-widest px-4 py-2 hover:bg-[#b76e79] transition-colors cursor-pointer">
        Eu Quero
      </button>
      <Link
        to={`/produto/${product.id}.html`}
        className="mt-2 text-[11px] uppercase tracking-wider text-gray-500 hover:text-black underline underline-offset-2">
        Ver detalhes
      </Link>
    </div>
  );
}

export default ProductCard

// Depois do build, guarda uma cópia do index.html gerado (com os scripts e estilos que têm hash no nome).
// A Lambda de GEO usa essa cópia como modelo para gerar as páginas estáticas de cada produto.
import { copyFileSync, existsSync } from 'node:fs';

if (!existsSync('dist/index.html')) {
  console.error('dist/index.html não existe: o build do Vite falhou?');
  process.exit(1);
}
copyFileSync('dist/index.html', 'dist/app-shell.html');
console.log('dist/app-shell.html criado.');

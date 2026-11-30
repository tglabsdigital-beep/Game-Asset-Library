import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const r=await build({entryPoints:['game.js'],bundle:true,minify:true,format:'iife',target:'es2020',write:false,legalComments:'inline'});
const template=await readFile('shell.html','utf8');
await mkdir('dist',{recursive:true});
await writeFile('dist/index.html',template.replace('<!-- GAME_SCRIPT -->',()=>'<script>'+r.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>'));
console.log('Single HTML built');

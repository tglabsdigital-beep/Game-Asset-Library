import {build} from 'esbuild';import {readFile,writeFile,mkdir} from 'node:fs/promises';import {createHash} from 'node:crypto';
const result=await build({entryPoints:['game.mjs'],bundle:true,write:false,format:'iife',target:'es2022',minify:true});
const src=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html=(await readFile('shell.html','utf8')).replace('/* BUNDLE */',()=>src);
await mkdir('dist',{recursive:true});await writeFile('dist/index.html',html);await writeFile('dist/SHA256.txt',createHash('sha256').update(html).digest('hex')+'  index.html\n');

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Script } from 'node:vm';
const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
const match=html.match(/<script type="module">([\s\S]*?)<\/script>/);
if(!match)throw new Error('Missing game module');
new Script('(async()=>{'+match[1].replace(/^import .*;\s*$/gm,'')+'\n})');
const manifest=JSON.parse(html.match(/const manifest=(.*?);\n/)[1]);
const paths=new Set();
for(const asset of manifest)for(const file of asset.files){
 if(paths.has(file.path)||!Number.isSafeInteger(file.bytes)||file.bytes<=0||!(/^[0-9a-f]{64}$/).test(file.sha256))throw new Error('Invalid manifest: '+file.path);
 paths.add(file.path);
}
await mkdir(new URL('./dist/',import.meta.url),{recursive:true});
await writeFile(new URL('./dist/index.html',import.meta.url),html);
console.log('Single HTML build:',paths.size,'verified manifest entries');

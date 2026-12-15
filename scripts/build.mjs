import {readFile,writeFile,mkdir,rm,copyFile} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
const collector=(await readFile('worker/collector.mjs','utf8')).replace(/export /g,'');
const entry=(await readFile('worker/index.js','utf8')).replace(/^import .*?;\n/,'');
const logoBase64=(await readFile('assets/stadspot-logo.png')).toString('base64');
const portableCode=collector+'\n'+await readFile('independent-updater/entry.mjs','utf8');const setup=await readFile('independent-updater/setup.html','utf8');await writeFile('dist/server/index.js',collector+'\nconst logoBase64='+JSON.stringify(logoBase64)+';\nconst portableDownload='+JSON.stringify(portableCode)+';\nconst setupHtml='+JSON.stringify(setup)+';\n'+entry);await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Built site and event collector');

await mkdir('independent-updater',{recursive:true});const portable=collector+'\n'+await readFile('independent-updater/entry.mjs','utf8');await writeFile('independent-updater/worker.js',portable);

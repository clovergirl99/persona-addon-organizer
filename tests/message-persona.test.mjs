import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {setImmediate as tick} from 'node:timers/promises';
const source=readFileSync(new URL('../frontend.js',import.meta.url),'utf8').replace(/export\s*\{\s*setup\s*\};?\s*$/,'');
function harness({count=1,enabled=true,fetchDetail,getPersonas=()=>[],activePersona=()=>''}={}){
 const {document,window}=parseHTML('<html><body>'+Array.from({length:count},()=>'<article data-component="BubbleMessage" data-part="user"><div class="_headerLeft_test"><div class="_avatar_test"><img src="/api/v1/personas/p/avatar?chat_id=x"></div><div class="_metaWrap_test"><span class="_name_test">User</span></div></div></article>').join('')+'</body></html>');
 let injections=0,reads=0;
 const context={document,console,getComputedStyle:()=>({getPropertyValue:()=>enabled?'1':''})};
 runInNewContext(source+'\nglobalThis.factory=createUserPersonaDetails;',context);
 const api=context.factory({dom:{inject(target,html){injections++;const w=document.createElement('div');w.innerHTML=html;target.append(w);return w;},uninject:w=>w.remove()}},{getPersonas,activePersona,fetchDetail:async id=>{reads++;return fetchDetail?fetchDetail(id):{id,title:'The main baby',description:'A saved description.\n\nSecond paragraph.'};}});
 return{api,document,window,counts:()=>({injections,reads}),setEnabled:v=>{enabled=v;}};
}
test('one persona read serves virtualized user messages and repeated scans stay idle',async()=>{
 const h=harness({count:40});h.api.scan();await tick();
 assert.deepEqual(h.counts(),{injections:40,reads:1});
 const html=h.document.body.innerHTML;
 for(let i=0;i<50;i++)h.api.scan();await tick();
 assert.equal(h.document.body.innerHTML,html);assert.deepEqual(h.counts(),{injections:40,reads:1});
 assert.equal(h.document.querySelector('summary').textContent,'Dreaming of');
 assert.equal(h.document.querySelector('.pao-persona-tagline').textContent,'The main baby');
 assert.equal(h.document.querySelector('.pao-persona-description').textContent,'A saved description.\n\nSecond paragraph.');
 assert.equal(h.document.querySelectorAll('dialog').length,0);h.api.destroy();assert.equal(h.document.querySelectorAll('.pao-message-persona-host').length,0);
});
test('other themes receive no UI or fetch; cached saved fields render as safe literal text',async()=>{
 const h=harness({enabled:false,getPersonas:()=>[{id:'p',title:'<img src=x onerror=alert(1)>',description:'{{user}} is a reader.\n<script>bad()</script>'}]});
 h.api.scan();await tick();assert.deepEqual(h.counts(),{injections:0,reads:0});
 h.setEnabled(true);h.api.scan();await tick();assert.equal(h.counts().reads,0);
 assert.equal(h.document.querySelector('.pao-persona-tagline').textContent,'<img src=x onerror=alert(1)>');
 assert.equal(h.document.querySelectorAll('.pao-message-persona-host img,.pao-message-persona-host script').length,0);
 h.setEnabled(false);h.api.scan();assert.equal(h.document.querySelectorAll('.pao-message-persona-host').length,0);
});
test('recycled message cannot receive a late response from its previous persona',async()=>{
 let resolve;const h=harness({fetchDetail:id=>id==='p'?new Promise(r=>{resolve=r;}):{id,title:'Other persona',description:'Correct description'}});
 h.api.scan();await tick();h.document.querySelector('article').dataset.personaId='q';h.api.scan();await tick();
 resolve({id:'p',title:'Wrong persona',description:'Wrong description'});await tick();
 assert.equal(h.document.querySelectorAll('.pao-message-persona-host').length,1);assert.equal(h.document.querySelector('.pao-persona-tagline').textContent,'Other persona');
});
test('persona refresh updates text without replacing or closing the disclosure',async()=>{
 let title='Old';const h=harness({getPersonas:()=>[{id:'p',title,description:title+' description'}]});h.api.scan();await tick();
 const details=h.document.querySelector('details');details.open=true;title='New';h.api.invalidate('p');await tick();h.api.scan();
 assert.equal(h.document.querySelector('details'),details);assert.equal(details.open,true);assert.equal(h.document.querySelector('.pao-persona-tagline').textContent,'New');assert.equal(h.counts().reads,0);
});
test('failed reads do not create retry loops and invalidation permits a new attempt',async()=>{
 let fail=true;const h=harness({fetchDetail:id=>{if(fail)throw Error('offline');return{id,title:'',description:''};}});
 h.api.scan();await tick();for(let i=0;i<20;i++)h.api.scan();assert.equal(h.counts().reads,1);
 fail=false;h.api.invalidate();await tick();assert.equal(h.counts().reads,2);assert.equal(h.document.querySelector('.pao-persona-tagline').hidden,true);assert.equal(h.document.querySelector('.pao-persona-description').textContent,'No persona description.');
});

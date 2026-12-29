(()=>{
const $=id=>document.getElementById(id), PRE='vrj-msgr-v1-', MAX=25*1024*1024;
let peer, conn, name='', live=false, urls=[], timer, typingT, lastTyping=0, seq=0;

const view=id=>['menu','create','join','wait','ask'].forEach(v=>$(v).hidden=v!==id);
const say=t=>$('msg').textContent=t||'';
const send=d=>{ if(conn&&conn.open) conn.send(d) };

// Wipes everything held in memory and returns to the start screen
function reset(note){
  live=false; clearTimeout(timer);
  const p=peer; peer=conn=null;
  if(p) setTimeout(()=>p.destroy(),200);
  urls.forEach(URL.revokeObjectURL); urls=[]; name='';
  $('list').textContent=''; $('peerName').textContent=''; $('code').textContent='';
  document.querySelectorAll('input').forEach(i=>i.value='');
  $('chat').classList.remove('on'); $('home').classList.add('on');
  view('menu'); say(note);
}
const leave=note=>{ send({t:'bye'}); reset(note) };

function start(other){
  live=true; clearTimeout(timer); say('');
  $('peerName').textContent=String(other).slice(0,40); $('state').textContent='Connected';
  $('home').classList.remove('on'); $('chat').classList.add('on');
  history.pushState({chat:1},'');
  peer.disconnect(); // code stops working for anyone else
}

function wire(c,onData){
  c.on('data',d=>{ if(c===conn&&d) onData(d) });
  const gone=()=>{ if(c!==conn) return; if(live) reset('Chat ended. Everything was cleared.'); else { conn=null; reset('Connection closed.') } };
  c.on('close',gone); c.on('error',gone);
}

function onChat(d){
  if(d.t==='bye') return reset('The other person left. Chat cleared.');
  if(d.t==='typing'){ $('state').textContent='typing…'; clearTimeout(typingT); typingT=setTimeout(()=>$('state').textContent='Connected',1500); return }
  if(d.t==='ack'){ const s=document.querySelector(`[data-id="${Number(d.id)}"] small`); if(s&&!s.textContent.endsWith('✓✓')) s.textContent+='✓'; return }
  if(d.t==='text'&&typeof d.body==='string') add(d,false);
  else if(d.t==='file'&&d.data&&d.data.byteLength<=MAX) add(d,false);
  else return;
  send({t:'ack',id:d.id});
}

function add(d,me){
  const el=document.createElement('div'); el.className='m'+(me?' me':''); if(me) el.dataset.id=d.id;
  if(d.t==='text') el.append(d.body.slice(0,4000));
  else{
    const mime=String(d.mime||''), safe=/^(image\/(png|jpe?g|gif|webp)|video\/[\w.-]+|audio\/[\w.-]+)$/.test(mime);
    const url=URL.createObjectURL(new Blob([d.data],{type:safe?mime:'application/octet-stream'})); urls.push(url);
    const kind=safe?mime.split('/')[0]:'file';
    const n=document.createElement({image:'img',video:'video',audio:'audio',file:'a'}[kind]);
    if(kind==='file'){ n.href=url; n.download=String(d.name); n.textContent='📎 '+d.name }
    else { n.src=url; n.controls=true; n.playsInline=true; n.alt=String(d.name) }
    el.append(n);
  }
  const s=document.createElement('small');
  s.textContent=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+(me?' ✓':'');
  el.append(s); $('list').append(el);
  const down=()=>$('list').scrollTop=$('list').scrollHeight;
  down(); el.querySelectorAll('img,video').forEach(m=>m.onload=m.onloadedmetadata=down);
}

function host(tries=0){
  const code=String(10000+crypto.getRandomValues(new Uint32Array(1))[0]%90000);
  const p=peer=new Peer(PRE+code);
  p.on('open',()=>{ if(p!==peer||live) return; $('code').textContent=code; view('wait'); say('') });
  p.on('connection',c=>{
    if(conn||live||p!==peer){ c.on('open',()=>c.close()); return }
    conn=c;
    wire(c,d=>{
      if(live) return onChat(d);
      if(d.t==='hello'){ c.other=String(d.name).slice(0,40); $('who').textContent=c.other; view('ask') }
    });
  });
  p.on('error',e=>{
    if(p!==peer||live) return;
    if(e.type==='unavailable-id'&&tries<5){ p.destroy(); host(tries+1) }
    else reset('Could not create a chat. Check your internet and try again.');
  });
}

function join(code){
  const p=peer=new Peer();
  const fail=t=>{ if(p===peer&&!live) reset(t) };
  timer=setTimeout(()=>fail('No answer. Check the code, or try another network.'),45000);
  p.on('open',()=>{
    if(p!==peer||conn) return;
    const c=conn=p.connect(PRE+code,{reliable:true});
    wire(c,d=>{ if(live) return onChat(d); if(d.t==='accept') start(d.name); else if(d.t==='reject') fail('Your request was rejected.') });
    c.on('open',()=>{ send({t:'hello',name}); say('Waiting for them to accept…') });
  });
  p.on('error',e=>fail(e.type==='peer-unavailable'?'This code is wrong or expired.':'Connection failed. Check your internet.'));
}

document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{ say(''); view(b.dataset.go) });
document.querySelectorAll('.back').forEach(b=>b.onclick=()=>reset());
$('doCreate').onclick=()=>{ name=$('cname').value.trim(); if(!name) return say('Enter your full name.'); if(peer) return; say('Creating code…'); host() };
$('doJoin').onclick=()=>{ name=$('jname').value.trim(); const code=$('jcode').value.trim();
  if(!name) return say('Enter your full name.'); if(!/^\d{5}$/.test(code)) return say('Enter the 5-digit code.'); if(peer) return; say('Connecting…'); join(code) };
$('jcode').oninput=e=>e.target.value=e.target.value.replace(/\D/g,'');
$('copy').onclick=()=>navigator.clipboard.writeText($('code').textContent).then(()=>say('Code copied.'),()=>say('Copy the code by hand.'));
$('yes').onclick=()=>{ if(!conn) return; send({t:'accept',name}); start(conn.other) };
$('no').onclick=()=>{ const c=conn; conn=null; if(c){ c.send({t:'reject'}); setTimeout(()=>c.close(),300) } view('wait') };

$('form').onsubmit=e=>{ e.preventDefault(); const body=$('text').value.trim(); if(!body||!live) return;
  const d={t:'text',id:++seq,body}; send(d); add(d,true); $('text').value=''; $('text').focus() };
$('text').oninput=()=>{ if(Date.now()-lastTyping>1000){ lastTyping=Date.now(); send({t:'typing'}) } };
$('file').onchange=async e=>{ const f=e.target.files[0]; e.target.value=''; if(!f||!live) return;
  if(f.size>MAX) return alert('File must be under 25 MB.');
  const c=conn, data=await f.arrayBuffer(); if(!live||c!==conn) return;
  const d={t:'file',id:++seq,name:f.name,mime:f.type,data}; send(d); add(d,true) };

$('leave').onclick=()=>history.back();
addEventListener('popstate',()=>{ if(live) leave('You left. Chat cleared.') });
addEventListener('pagehide',()=>{ if(peer) leave() });
})();

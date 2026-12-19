const $ = s => document.querySelector(s)
const main = $('main')
const local = ['127.0.0.1','localhost'].includes(location.hostname)
let token='', timer
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
function note(msg){
  $('output').textContent=msg
  clearTimeout(timer)
  timer=setTimeout(()=>$('output').textContent='',4500)
}
async function api(action,data={}){
  const headers={'Content-Type':'application/json'}
  if(token) headers.Authorization='Bearer '+token
  const r=await fetch('/api/registration',{method:'POST',headers,body:JSON.stringify({...data,action})})
  const body=await r.json().catch(()=>null)
  if(!r.ok||!body) throw Object.assign(Error(body?.error||'Servicio no disponible.'),{status:r.status})
  return body
}
window.onunhandledrejection=e=>{e.preventDefault();note(e.reason.message)}
window.onhashchange=()=>location.reload()
function input(name,label,type='text',attrs=''){
  return `<label>${label}<input name="${name}" type="${type}" maxlength="120" ${attrs}></label>`
}
const fields=rows=>rows.map(([n,l,t,a=''])=>input(n,l,t,'required '+a)).join('')
function submit(fn){
  $('form').onsubmit=async e=>{
    e.preventDefault()
    const btn=e.target.querySelector('[type=submit]')
    btn.disabled=true
    try{await fn(Object.fromEntries(new FormData(e.target)))}finally{btn.disabled=false}
  }
}
function copy(value){
  navigator.clipboard.writeText(value).then(()=>note('Copiado'),()=>note('Selecciona el texto y cópialo manualmente.'))
}
const dates=b=>b.start.replace('T',' ')+' → '+b.end.replace('T',' ')+' · Bogotá'
const count=b=>`${b.guests.length} de ${b.expected} huéspedes`
const pending=b=>b.guests.filter(p=>!p.approved).length
async function list(){
  let bookings
  try{bookings=await api('list')}catch(e){
    main.className='narrow'
    if(![401,403].includes(e.status)){
      main.innerHTML=`<h1>Reservas</h1><section><p>No se pudo conectar con el servicio de reservas${e.status?' (HTTP '+e.status+')':''}. Intenta de nuevo en unos minutos.</p><button>Reintentar</button></section>`
      $('main button').onclick=list
      return
    }
    if(!local){
      const session=await fetch('/.auth/me',{cache:'no-store'}).then(r=>r.json()).catch(()=>null)
      if(session?.clientPrincipal){
        main.innerHTML='<h1>Acceso de anfitrión</h1><section><p>Tu cuenta inició sesión, pero no tiene acceso a las reservas. Verifica que aceptaste la invitación con el rol host.</p><a href="/.auth/logout">Cerrar sesión</a></section>'
        return
      }
    }
    main.innerHTML=`<h1>Acceso de anfitrión</h1><section>${local?`<form>${fields([['key','Clave local (.local-host)','password']])}<br><br><button type=submit>Entrar</button></form>`:'<p>Inicia sesión para ver tus reservas.</p><a href="/.auth/login/aad">Entrar con Microsoft</a>'}</section>`
    if(local) submit(d=>{token=d.key;list()})
    if(token) note(e.message)
    return
  }
  main.className=''
  main.innerHTML=`<div class=bar><h1>Reservas</h1><button id=new>＋ Nueva reserva</button></div>
  ${bookings.map(b=>`<section class=bar><div><h2>${esc(b.unit)} · ${esc(b.reference)}</h2><small>${dates(b)}</small></div>
  <div>${count(b)} · ${pending(b)} pendientes</div><button class=alt>Revisar</button></section>`).join('')||'<section>Crea tu primera reserva para compartir el registro.</section>'}`
  $('#new').onclick=create
  document.querySelectorAll('section button').forEach((btn,i)=>btn.onclick=()=>review(bookings[i]))
}
function create(){
  main.className='narrow'
  main.innerHTML=`<h1>Nueva reserva</h1><p>Hora de Bogotá (UTC−5)</p><section><form><div class=grid>${fields([
    ['unit','Unidad'],['reference','Referencia Airbnb'],['start','Entrada','datetime-local'],['end','Salida','datetime-local'],['expected','Huéspedes','number','min=1 max=50']
  ])}</div><div class=bar><button type=button class=alt>Cancelar</button><button type=submit>Crear reserva</button></div></form></section>`
  $('.alt').onclick=list
  submit(async d=>{
    const r=await api('create',{...d,expected:Number(d.expected)})
    review(r.booking,r.code)
  })
}
const labels={names:'Nombres',surnames:'Apellidos',type:'Tipo de documento',number:'Número de documento',email:'Correo',phone:'Teléfono',residence:'Ciudad de residencia',origin:'Ciudad de origen'}
function review(b,code){
  main.className=''
  const id=b.id, link=location.origin+'/#'+id
  const active=b.active && Date.parse(b.end+'-05:00')>Date.now()
  const row=p=>[b.unit,dates(b),...Object.keys(labels).map(k=>p[k]),b.purpose,b.plate].filter(Boolean).join(' · ')
  main.innerHTML=`<div class=bar><button class=alt id=back>← Reservas</button><button class=alt id=refresh>Actualizar</button></div>
  <section><h1>${esc(b.unit)} · ${esc(b.reference)}</h1><p>${dates(b)}</p>
  <div class=bar><strong>${count(b)}</strong><b>${pending(b)} por ingresar en Vecindapp</b></div>
  <progress value="${b.guests.length}" max="${b.expected}"></progress>
  <p>Motivo · ${esc(b.purpose||'Sin enviar')} &nbsp; Placa · ${esc(b.plate||'—')}</p>
  ${active?`<p>Enlace válido hasta la salida<br>${link}</p>${code?`<p>Código de un solo vistazo · <b id=secret>${code}</b><br>Guárdalo ahora y compártelo por separado.</p>`:''}`:'<p>Enlace inactivo</p>'}
  <div class=bar>${active?'<button id=link>Copiar enlace</button>'+(code?'<button id=code>Copiar código</button>':'')+'<button class=danger id=revoke>Revocar</button>':''}
  <button id=renew class=alt>Generar nuevo código</button></div></section>
  <h2>Turista / Huésped</h2>
  ${b.guests.map((p,i)=>`<article><div class=bar><h2>${esc(p.names+' '+p.surnames)}</h2><span class="tag ${p.approved?'ok':''}">${p.approved?'Aprobado':'Pendiente en Vecindapp'}</span></div>
  <p>${esc(row(p))}</p><div class=bar><button>Copiar fila</button>
  <label><input type=checkbox name=particular ${p.particular?'checked':''}> Particular existente</label>
  <label><input type=checkbox name=approved ${p.approved?'checked':''}> Turista aprobado</label></div></article>`).join('')}
  ${Array.from({length:b.expected-b.guests.length},(_,i)=>`<div class=row><b>Huésped ${b.guests.length+i+1}</b> <span class="tag wait">Sin enviar</span><br><small>Faltan · ${Object.values(labels).join(', ')}</small></div>`).join('')}
  <button class=danger id=delete>Eliminar reserva</button>`
  $('#back').onclick=list
  $('#refresh').onclick=async()=>{const current=(await api('list')).find(x=>x.id===id);current?review(current):list()}
  if(active){
    $('#link').onclick=()=>copy(link)
    if(code) $('#code').onclick=()=>copy(code)
    $('#revoke').onclick=async()=>review((await api('revoke',{id})).booking)
  }
  $('#renew').onclick=async()=>{
    if(!confirm('¿Invalidar el código anterior?')) return
    const r=await api('renew',{id})
    review(r.booking,r.code)
  }
  $('#delete').onclick=async()=>{
    if(confirm('¿Eliminar definitivamente la reserva y todos sus huéspedes?')){
      await api('delete',{id});list()
    }
  }
  document.querySelectorAll('article').forEach((el,index)=>{
    el.querySelector('button').onclick=()=>copy(row(b.guests[index]))
    el.onchange=async({target})=>{
      const value=target.checked
      target.checked=!value
      review((await api('status',{id,index,key:target.name,value})).booking)
    }
  })
}
function guest(id){
  main.className='narrow'
  main.innerHTML=`<h1>Registro de huéspedes</h1><section><form>${fields([['code','Código enviado por tu anfitrión','password']])}<br><br><button type=submit>Continuar</button></form></section>`
  submit(async({code})=>{
    const auth={id,code}
    const {expected}=await api('open',auth)
    main.innerHTML=`<h1>Datos de tu viaje</h1><p>Registra hasta ${expected} personas. Si ya enviaste una parte del grupo, agrega solo a quienes faltan. Se conservan el motivo y la placa del primer envío.</p>
    <form><section><div class=grid>${fields([['purpose','Motivo del viaje']])}${input('plate','Placa (opcional)')}</div>
    <h2>Ciudades compartidas</h2><p>Puedes cambiarlas para cada persona.</p>
    <div class=grid>${fields([['residence',labels.residence],['origin',labels.origin]])}</div></section>
    <div id=people></div><div class=bar><button type=button class=alt id=add>＋ Agregar huésped</button><button type=submit>Enviar registro</button></div></form>`
    const people=$('#people')
    function update(){
      $('#add').disabled=people.children.length>=expected
      Array.from(people.children).forEach((el,i)=>{
        el.querySelector('h2').textContent='Huésped '+(i+1)
        el.querySelector('button').hidden=people.children.length===1
      })
    }
    function add(){
      const el=document.createElement('article')
      el.innerHTML=`<div class=bar><h2></h2><button type=button class=danger>Quitar</button></div><div class=grid>
      ${fields([['names','Nombres'],['surnames','Apellidos']])}
      <label>Tipo de documento<select name=type>${['CC','CE','Pasaporte','TI','RC','PPT','Otro'].map(t=>`<option>${t}</option>`).join('')}</select></label>
      ${fields([['number',labels.number],['email','Correo electrónico','email'],['phone','Teléfono con indicativo','tel','placeholder="+573001234567" pattern="[+][1-9][0-9]{6,14}"']])}
      ${input('ownResidence','Residencia (si cambia)','text','placeholder="Usar ciudad compartida"')}
      ${input('ownOrigin','Origen (si cambia)','text','placeholder="Usar ciudad compartida"')}</div>`
      el.querySelector('button').onclick=()=>{el.remove();update()}
      people.append(el);update()
    }
    $('#add').onclick=add
    add()
    submit(async d=>{
      const guests=Array.from(people.children,el=>{
        const p=Object.fromEntries(Array.from(el.querySelectorAll('input,select'),x=>[x.name,x.value]))
        return {...p,residence:p.ownResidence||d.residence,origin:p.ownOrigin||d.origin}
      })
      await api('submit',{...auth,guests,purpose:d.purpose,plate:d.plate})
      main.innerHTML='<section><h1>Envío recibido</h1><p>Los documentos repetidos conservan sus datos anteriores. Para corregir datos, contacta a tu anfitrión.</p></section>'
    })
  })
}
location.hash?guest(location.hash.slice(1)):list()

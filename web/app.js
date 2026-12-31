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
const tips={
  key:'Clave de prueba que se guarda en .local-host.',
  code:'Tu anfitrión te envió este código junto con las instrucciones de registro.',
  unit:'Número o nombre del apartamento reservado.',
  reference:'Código de confirmación que aparece en la reserva de Airbnb.',
  start:'Primer día de acceso al apartamento, en hora de Bogotá.',
  end:'Último día de la estadía. El enlace vence a la hora de salida.',
  expected:'Incluye a todas las personas que se alojarán, también a los menores.',
  purpose:'Selecciona el motivo principal de la estadía del grupo.',
  plate:'Escribe la placa si vas a ingresar en vehículo.',
  names:'Escribe todos los nombres tal como aparecen en el documento.',
  firstSurname:'Escribe el primer apellido completo, incluso si es compuesto.',
  secondSurname:'Si tu documento tiene un solo apellido, deja este campo vacío.',
  birthDate:'Fecha de nacimiento que figura en el documento de identidad.',
  type:'Elige el documento que presentarás al llegar.',
  number:'Copia el número del documento, incluidas las letras y los ceros iniciales.',
  email:'Correo de contacto del huésped. Para menores puedes usar el de su responsable.',
  phoneCountry:'Elige el país del número de teléfono, aunque vivas en otro país.',
  phone:'Escribe el número con su código de área. El indicativo del país ya está seleccionado.',
  residenceCountry:'País donde vives habitualmente. Puede ser diferente a tu nacionalidad.',
  residence:'Ciudad donde vives habitualmente.',
  originCountry:'País desde donde viajas a Armenia para esta estadía.',
  origin:'Ciudad desde donde viajas a Armenia. No es tu lugar de nacimiento.',
}
let serial=0
function help(name,title){
  return `<button class=info type=button data-tip="${name}" aria-label="Ayuda sobre ${title}" aria-expanded=false>i</button>`
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-tip]')
  if(!btn)return
  const expanded=btn.getAttribute('aria-expanded')==='true'
  btn.setAttribute('aria-expanded',String(!expanded))
  if(expanded)btn.nextElementSibling.remove()
  else btn.insertAdjacentHTML('afterend',`<small class=hint role=status>${tips[btn.dataset.tip]}</small>`)
})
function control(name,title,render){
  const id='field'+serial++
  return `<div class=field><label for="${id}">${title}</label>${help(name,title)}${render(id)}</div>`
}
function input(name,title,type='text',attrs=''){
  return control(name,title,id=>`<input id="${id}" name="${name}" type="${type}" maxlength="120" ${attrs}>`)
}
function selectField(name,title,options){
  return control(name,title,id=>`<select required id="${id}" name="${name}"><option value="">Selecciona</option>${options.map(v=>`<option>${esc(v)}</option>`).join('')}</select>`)
}
const regions = new Intl.DisplayNames(['es-CO'],{type:'region'})
const countryName = code => code ? regions.of(code) : ''
const flag = code => Array.from(code,c=>String.fromCodePoint(c.charCodeAt(0)+127397)).join('')
const minorNote='Menor de edad al ingreso. Debe venir con su padre, madre o representante legal, o presentar una autorización escrita de uno de ellos.'
function country(name,title){
  return control(name,title,id=>`<button type=button class=country id="${id}" aria-haspopup=dialog data-name="${name}"></button><input type=hidden name="${name}" value="CO">`)
}
function setupCountries(form,codes){
  const countries=Object.keys(codes).sort((a,b)=>countryName(a).localeCompare(countryName(b),'es'))
  const dialog=$('dialog')
  const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const caption=(c,phone)=>flag(c)+' '+countryName(c)+(phone?' +'+codes[c]:'')
  form.addEventListener('click',e=>{
    const button=e.target.closest('.country')
    if(!button)return
    const phone=button.dataset.name==='phoneCountry'
    const search=dialog.querySelector('input'), results=dialog.querySelector('.results')
    search.value=''
    search.oninput=()=>{
      const query=normalize(search.value.trim())
      results.replaceChildren()
      for(const c of countries){
        const title=caption(c,phone)
        if(!normalize(title+' '+c).includes(query))continue
        const choice=document.createElement('button')
        choice.type='button'
        choice.textContent=title
        choice.onclick=()=>{
          button.nextElementSibling.value=c
          button.textContent=title
          dialog.close()
        }
        results.append(choice)
      }
      if(!results.childElementCount)results.textContent='No encontramos ese país.'
      results.scrollTop=0
    }
    search.oninput()
    dialog.showModal()
    search.focus()
  })
  return el=>el.querySelectorAll('.country').forEach(btn=>{
    btn.textContent=caption(btn.nextElementSibling.value,btn.dataset.name==='phoneCountry')
  })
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
async function copy(button,value){
  try{
    await navigator.clipboard.writeText(value)
    clearTimeout(button.resetTimer)
    button.textContent='✓'
    button.setAttribute('aria-label','Copiado')
    button.resetTimer=setTimeout(()=>{
      button.innerHTML=copyIcon
      button.setAttribute('aria-label',button.title)
    },1600)
  }catch{
    const modal=document.createElement('dialog')
    modal.innerHTML='<form method=dialog><label>Copia el texto manualmente<textarea readonly rows=6></textarea></label><button>Cerrar</button></form>'
    document.body.append(modal)
    modal.onclose=()=>modal.remove()
    const area=modal.querySelector('textarea')
    area.value=value
    modal.showModal()
    area.select()
  }
}
const dates=b=>b.start.replace('T',' ')+' → '+b.end.replace('T',' ')+' · Bogotá'
const months=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
function shortDates(b){
  const [year,month,day]=b.start.slice(0,10).split('-').map(Number)
  const [endYear,endMonth,endDay]=b.end.slice(0,10).split('-').map(Number)
  const start=months[month-1]+' '+day
  const end=months[endMonth-1]+' '+endDay
  if(year!==endYear) return start+', '+year+' – '+end+', '+endYear
  return start+' – '+(month===endMonth?endDay:end)
}
const count=b=>`${b.guests.length} de ${b.expected} huéspedes`
let selectedPeriod='today'
const periods={today:'Hoy',upcoming:'Próximas',past:'Pasadas'}
const bogotaDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota'})
function stayStatus(b,now){
  if(Date.parse(b.end+'-05:00')<=now) return {period:'past',label:'Finalizada',style:'wait'}
  if(b.start.slice(0,10)>bogotaDay.format(now)) return {period:'upcoming',label:'Próxima',style:'wait'}
  if(Date.parse(b.start+'-05:00')>now) return {period:'today',label:'Entrada hoy',style:''}
  return {period:'today',label:b.end.startsWith(bogotaDay.format(now))?'Salida hoy':'En curso',style:'ok'}
}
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
  <div class=periods role=group aria-label="Filtrar reservas">
    ${Object.entries(periods).map(([key,label])=>`<button data-period="${key}">${label}</button>`).join('')}
  </div><div id=results aria-live=polite></div>`
  $('#new').onclick=create
  const results=$('#results')
  const buttons=document.querySelectorAll('[data-period]')
  let refreshTimer
  function render(){
    if(!results.isConnected) return
    clearTimeout(refreshTimer)
    const now=Date.now()
    const midnight=Date.parse(bogotaDay.format(now)+'T00:00:00-05:00')+86400000
    let next=midnight
    for(const b of bookings){
      for(const time of [b.start,b.end]){
        const boundary=Date.parse(time+'-05:00')
        if(boundary>now && boundary<next) next=boundary
      }
    }
    refreshTimer=setTimeout(render,next-now)
    buttons.forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.period===selectedPeriod))
    const visible=bookings.map(b=>({b,...stayStatus(b,now)}))
      .filter(item=>item.period===selectedPeriod)
      .sort((x,y)=>selectedPeriod==='past'?y.b.end.localeCompare(x.b.end):x.b.start.localeCompare(y.b.start))
    const empty={today:'No hay reservas para hoy.',upcoming:'No hay próximas reservas.',past:'No hay reservas pasadas.'}
    results.innerHTML=visible.map(({b,label,style})=>`<section class=bar><div><h2>${esc(b.unit)} · ${esc(b.reference)}</h2><small>${shortDates(b)}</small></div>
      <span class="tag ${style}">${label}</span><div>${count(b)}</div><button class=alt>Revisar</button></section>`).join('')||
      `<section>${bookings.length?empty[selectedPeriod]:'Crea tu primera reserva para compartir el registro.'}</section>`
    results.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>review(visible[i].b))
  }
  buttons.forEach(btn=>btn.onclick=()=>{selectedPeriod=btn.dataset.period;render()})
  render()
}
function create(){
  main.className='narrow'
  main.innerHTML=`<h1>Nueva reserva</h1><p>Entrada a las 3 p. m. · Salida a las 11 a. m. (hora de Bogotá)</p><section><form><div class=grid>${fields([
    ['unit','Unidad'],['reference','Referencia Airbnb'],['start','Entrada','date'],['end','Salida','date'],['expected','Huéspedes','number','min=1 max=50']
  ])}</div><div class=bar><button type=button class=alt>Cancelar</button><button type=submit>Crear reserva</button></div></form></section>`
  $('[name=start]').onchange=e=>{
    const end=$('[name=end]')
    if(!e.target.value){end.removeAttribute('min');return}
    const next=new Date(e.target.value+'T00:00:00Z')
    next.setUTCDate(next.getUTCDate()+1)
    end.min=next.toISOString().slice(0,10)
  }
  $('.alt').onclick=list
  submit(async d=>{
    const r=await api('create',{...d,expected:Number(d.expected)})
    selectedPeriod=stayStatus(r.booking,Date.now()).period
    review(r.booking,r.code)
  })
}
const labels={names:'Nombres',firstSurname:'Primer apellido',birthDate:'Fecha de nacimiento',type:'Tipo de documento',number:'Número de documento',email:'Correo',phone:'Teléfono',residenceCountry:'País de residencia',originCountry:'País de origen',residence:'Ciudad de residencia',origin:'Ciudad de origen'}
const copyIcon='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v8a2 2 0 0 0 2 2h1"/></svg>'
function copyButton(title,id=''){
  return `<button type="button" class="copyIcon" ${id?'id="'+id+'"':''} aria-label="${title}" title="${title}">${copyIcon}</button>`
}
function generateCode(b){
  const hasGuests=b.guests.length>0
  const modal=document.createElement('dialog')
  modal.setAttribute('aria-labelledby','editTitle')
  modal.innerHTML=`<form><h2 id=editTitle>Generar código</h2>
    <p>${hasGuests?'El titular podrá ver y editar los datos de todo el grupo, incluidos documentos y fechas de nacimiento. El código vence en 30 minutos, al guardar o a la salida.':'El titular recibirá un formulario en blanco. El código se desactiva al completar el grupo o a la salida.'}</p>
    <label>Máximo de huéspedes en total<input type=number name=limit min="${b.expected}" max=50 required value="${b.expected}"></label>
    <p>Aumenta el máximo para permitir más huéspedes.${b.active?' El código anterior dejará de funcionar.':''}</p>
    ${hasGuests?'<label class=same><input type=checkbox required> Verifiqué al titular y autorizo el acceso a los datos del grupo.</label>':''}
    <div class=bar><button type=button class=alt>Cancelar</button><button type=submit>Generar código</button></div></form>`
  document.body.append(modal)
  modal.onclose=()=>modal.remove()
  modal.querySelector('.alt').onclick=()=>modal.close()
  modal.querySelector('form').onsubmit=async e=>{
    e.preventDefault()
    const limit=Number(e.target.elements.limit.value)
    const action=hasGuests?'group':limit>b.expected?'extend':'renew'
    const fields=hasGuests?{limit,confirmDisclosure:true}:{expected:limit}
    modal.close()
    const r=await api(action,{id:b.id,...fields})
    review(r.booking,r.code)
    window.scrollTo(0,0)
  }
  modal.showModal()
}
function detail(label,value){
  return `<div><dt>${label}</dt><dd>${esc(value||'Sin registrar')}</dd></div>`
}
function guestCard(p,index){
  const name=[p.names,p.firstSurname||p.surnames,p.secondSurname].filter(Boolean).join(' ')
  const place=(city,country)=>[city,countryName(country)].filter(Boolean).join(', ')
  return `<article class=person>
    <div class=personHeading><span class=ordinal>${String(index+1).padStart(2,'0')}</span>
    <h2>${esc(name)}</h2>${copyButton('Copiar fila del huésped '+(index+1))}</div>
    ${p.minor?'<div class=minor>'+minorNote+'</div>':''}
    ${p.surnames?'<p>Registro anterior sin fecha de nacimiento, países ni apellidos separados.</p>':''}
    <dl class=facts>
      ${detail('Documento',p.type+' · '+p.number)}
      ${detail('Nacimiento',p.birthDate)}
      ${detail('Teléfono',p.phone)}
      ${detail('Correo electrónico',p.email)}
      ${detail('Residencia',place(p.residence,p.residenceCountry))}
      ${detail('Origen',place(p.origin,p.originCountry))}
    </dl></article>`
}
function review(b,code){
  main.className='review'
  const id=b.id, link=location.origin+'/booking'
  const valid=Date.parse(b.end+'-05:00')>Date.now()
  const group=b.groupEdit
  const active=b.active && valid && (!group||Date.parse(group.until)>Date.now())
  const missing=b.expected-b.guests.length
  const message=!valid?'Estadía finalizada':!active?'Código inactivo':group?
    'Edición del grupo hasta las '+group.until.slice(11,16)+' · Bogotá · máximo '+group.limit:
    Number.isInteger(b.correction)?'Corrección individual activa':'Registro abierto hasta completar el grupo o la salida'
  const row=p=>[b.unit,dates(b),p.names,p.firstSurname||p.surnames,p.secondSurname,p.birthDate,p.type,p.number,p.email,p.phone,countryName(p.residenceCountry),p.residence,countryName(p.originCountry),p.origin,b.purpose,b.plate].filter(Boolean).join(' · ')
  main.innerHTML=`<nav class=bar><button class=quiet id=back>← Reservas</button><button class=quiet id=refresh>Actualizar</button></nav>
    <div class=overview>
    <section><div class=kicker>Reserva · ${esc(b.reference)}</div><h1>Unidad ${esc(b.unit)}</h1>
    <p>${dates(b)}</p>
    <dl class=facts>${detail('Motivo',b.purpose)}${detail('Placa',b.plate||'—')}</dl></section>
    <section class=sharing>
      <div class=bar><h2>Acceso de huéspedes</h2>${active?'<button class=quiet id=revoke>Revocar</button>':''}</div>
      <small>${message}</small>
      ${active&&code?`<div class=shareLine><b id=secret>${code}</b>${copyButton('Copiar código','code')}</div>
        <small>Visible solo ahora. Compártelo únicamente con el titular.</small>`:''}
      ${valid?`<div class=shareLine><span id=address>${link}</span>${copyButton('Copiar enlace','link')}</div>
      <button id=generate>Generar código</button>`:''}
    </section></div>
    <div class=bar><strong>${count(b)}</strong><small>${missing?(missing===1?'Falta 1 registro':'Faltan '+missing+' registros'):'Registro completo'}</small></div>
    <progress aria-label="Huéspedes registrados" value="${b.guests.length}" max="${b.expected}"></progress>
    ${b.guests.map(guestCard).join('')}
    ${missing?`<details><summary>Datos pendientes de registro</summary><p>${Object.values(labels).join(', ')}</p></details>`:''}
    <button class=quiet id=delete>Eliminar reserva</button>`
  $('#back').onclick=list
  $('#refresh').onclick=async()=>{const current=(await api('list')).find(x=>x.id===id);current?review(current):list()}
  if(valid){
    $('#link').onclick=e=>copy(e.currentTarget,link)
    $('#generate').onclick=()=>generateCode(b)
  }
  if(active){
    if(code) $('#code').onclick=e=>copy(e.currentTarget,code)
    $('#revoke').onclick=async()=>review((await api('revoke',{id})).booking)
  }
  $('#delete').onclick=async()=>{
    if(confirm('¿Eliminar definitivamente la reserva y todos sus huéspedes?')){
      await api('delete',{id});list()
    }
  }
  document.querySelectorAll('.person .copyIcon').forEach((button,index)=>{
    button.onclick=()=>copy(button,row(b.guests[index]))
  })
}

function receipt(title,text,success=true){
  main.className='booking welcome'
  main.innerHTML=`<section class=receipt>
    <span class=stamp aria-hidden=true>${success?'✓':'!'}</span>
    <h1 tabindex="-1">${title}</h1><p>${text}</p></section>`
  $('main h1').focus()
}

function guest(){
  main.className='booking welcome'
  main.innerHTML=`<section class=entry>
    <img src="/armenia.svg" alt="" width=720 height=184>
    <div class=entryBody>
      <div class=kicker>Armenia · Quindío</div>
      <h1>Registro de huéspedes</h1>
      <p>Ingresa el código que recibiste de tu anfitrión para preparar tu llegada.</p>
      <form method=post class=access>
        ${input('code','Código de acceso','password','required autocomplete=one-time-code autocapitalize=none spellcheck=false placeholder="XXXX-XXXX-XXXX-XXXX"')}
        <button type=submit>Continuar <span aria-hidden=true>→</span></button>
      </form>
    </div></section>`
  submit(async({code})=>{
    const auth={code}
    const {expected,arrival,today,countries,purposes,correction,edit}=await api('open',auth)
    main.className='booking narrow'
    const arrivalLabel=new Intl.DateTimeFormat('es-CO',{dateStyle:'long',timeZone:'UTC'}).format(new Date(arrival))
    main.innerHTML=`<div class=kicker>Llegada · ${arrivalLabel}</div>
    <h1 tabindex="-1">Datos de tu viaje</h1>
    <p>${expected===1?'Completa tus datos para el registro.':'Registra hasta '+expected+' personas. Si ya enviaste datos, agrega solo a quienes faltan.'}</p>
    <div class=tracker>
      <div class=bar><b>Progreso de este envío</b><span id=percent></span></div>
      <progress aria-label="Campos obligatorios completos" max=100 value=0></progress>
      <div class=bar><small id=ready aria-live=polite></small><button type=button class=quiet id=nextField>Ver qué falta ↓</button></div>
    </div>
    <form method=post><section><h2>Sobre la estadía</h2><div class=grid>${selectField('purpose','Motivo del viaje',purposes)}${input('plate','Placa (opcional)')}</div>
    <small>El motivo y la placa se guardan con el primer envío.</small></section>
    <div id=people></div><div class="bar finish"><button type=button class=alt id=add>＋ Agregar huésped</button><button type=submit>Enviar registro</button></div></form>`
    $('main h1').focus()
    window.scrollTo(0,0)
    if(correction){
      $('main h1').textContent='Corrige tus datos'
      $('main p').textContent='Completa de nuevo todos tus datos. El código permite un solo envío para la persona indicada por el anfitrión.'
      $('main section').remove()
      $('main [type=submit]').textContent='Enviar corrección'
    }
    let expiryTimer
    if(edit){
      $('main h1').textContent='Corrige tu reserva'
      $('main p').textContent='Revisa los datos del grupo. Puedes registrar hasta '+expected+' personas en total.'
      $('main section small').textContent='Guarda todos los cambios en un solo envío antes de las '+edit.until.slice(11,16)+' (hora de Bogotá).'
      const purpose=$('[name=purpose]')
      if(!purposes.includes(edit.purpose))purpose.add(new Option(edit.purpose,edit.purpose))
      purpose.value=edit.purpose
      $('[name=plate]').value=edit.plate
      $('main [type=submit]').textContent='Guardar cambios'
      const clear=()=>{
        $('dialog').close()
        main.replaceChildren()
        location.replace('/booking')
      }
      expiryTimer=setTimeout(clear,Math.max(0,Date.parse(edit.until)-Date.now()))
      window.addEventListener('pageshow',e=>{if(e.persisted)clear()})
      const cancel=document.createElement('button')
      cancel.type='button'
      cancel.className='quiet'
      cancel.textContent='Salir sin guardar'
      cancel.onclick=clear
      $('main form').append(cancel)
    }
    const people=$('#people')
    const initCountries=setupCountries($('form'),countries)
    const locations=['residenceCountry','residence','originCountry','origin']
    function read(el){
      return Object.fromEntries(Array.from(el.querySelectorAll('[name]'),x=>[x.name,x.value.trim()]))
    }
    const form=people.closest('form')
    const missing=x=>!x.value.trim()||!x.validity.valid
    const required=parent=>Array.from(parent.querySelectorAll('[required]:enabled'))
    const cards=()=>Array.from(people.children)
    function expand(card,open){
      card.classList.toggle('folded',!open)
      card.querySelector('.fold').setAttribute('aria-expanded',String(open))
    }
    function progress(){
      const inputs=required(form)
      const pending=inputs.filter(missing)
      const percent=pending.length?Math.floor(100*(inputs.length-pending.length)/inputs.length):100
      $('.tracker progress').value=percent
      $('#percent').textContent=percent+'%'
      $('#nextField').hidden=!pending.length
      let complete=0
      for(const [i,card] of cards().entries()){
        const done=!required(card).some(missing)
        if(done)complete++
        card.querySelector('.done').hidden=!done
        card.querySelector('.ageFlag').hidden=card.querySelector('.minor').hidden
        const name=card.querySelector('[name=names]').value.trim()
        card.querySelector('.personTitle').textContent=name||'Huésped '+(i+1)
      }
      const summary=complete+' de '+people.children.length+' fichas listas'
      $('#ready').textContent=!pending.length?'Todo listo para enviar':people.children.length===1?'Completa los campos obligatorios':summary
    }
    form.addEventListener('input',e=>{
      const x=e.target
      if(x.required)x.setCustomValidity(x.value&&!x.value.trim()?'Completa este campo.':'')
      progress()
    })
    form.addEventListener('change',progress)
    form.addEventListener('invalid',e=>{
      const card=e.target.closest('article')
      if(card)expand(card,true)
    },true)
    $('#nextField').onclick=()=>{
      const target=required(form).find(missing)
      if(!target)return
      const card=target.closest('article')
      if(card)expand(card,true)
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'center'})
    }
    function update(){
      $('#add').hidden=people.children.length>=expected
      Array.from(people.children).forEach((el,i)=>{
        el.querySelector('.ordinal').textContent=String(i+1).padStart(2,'0')
        el.querySelector('.remove').hidden=people.children.length===1||i<(edit?.guests.length||0)
        el.querySelector('.same:not(.legacy-toggle)').hidden=i===0
        const same=i>0 && el.querySelector('.same:not(.legacy-toggle) input').checked
        const place=el.querySelector('.places')
        place.hidden=place.disabled=same
      })
      progress()
    }
    function add(saved){
      const el=document.createElement('article')
      el.innerHTML=`<div class=cardHead>
      <h2><button class=fold type=button aria-expanded=true>
      <span class=ordinal></span><span class=personTitle></span>
      <span class=ageFlag hidden>Menor</span>
      <span class=done hidden aria-label="Ficha lista">✓</span>
      <svg width=18 height=18 aria-hidden=true viewBox="0 0 20 20"><path d="M4 7l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button></h2><button type=button class="remove quiet">Quitar</button></div>
      <div class=grid>
      ${selectField('type','Tipo de documento',['CC','CE','Pasaporte','TI','RC','PPT','Otro'])}
      ${input('number',labels.number,'text','required')}
      ${input('names','Nombres','text','required')}
      ${input('firstSurname','Primer apellido','text','required')}
      ${input('secondSurname','Segundo apellido (opcional)')}
      ${input('birthDate','Fecha de nacimiento','date','required max="'+[today,arrival].sort()[0]+'"')}
      <div class=minor role=status hidden>${minorNote}</div>
      </div><h3>Contacto</h3><div class=grid>
      ${country('phoneCountry','País del teléfono')}
      ${input('phone','Teléfono','tel','required inputmode=tel autocomplete=tel-national')}
      ${input('email','Correo electrónico','email','required')}
      </div><h3>Residencia y origen del viaje</h3>
      <label class=same><input type=checkbox checked> Usar los mismos países y ciudades del huésped 1</label>
      <fieldset class=places><div class=grid>
      ${country('residenceCountry','País de residencia')}
      ${input('residence','Ciudad de residencia','text','required')}
      ${country('originCountry','País de origen')}
      ${input('origin','Ciudad de origen','text','required')}
      </div></fieldset>`
      el.querySelector('.fold').onclick=()=>expand(el,el.classList.contains('folded'))
      const birth=el.querySelector('[name=birthDate]')
      birth.oninput=()=>{
        const dob=birth.value
        const age=Number(arrival.slice(0,4))-Number(dob.slice(0,4))-Number(arrival.slice(5)<dob.slice(5))
        el.querySelector('.minor').hidden=!dob||!birth.validity.valid||age>=18
      }
      function copyLocations(target){
        const first=read(people.firstElementChild)
        for(const k of locations)target.querySelector('[name='+k+']').value=first[k]
        initCountries(target)
      }
      el.querySelector('.same input').onchange=e=>{
        if(!e.target.checked)copyLocations(el)
        update()
      }
      el.querySelector('.remove').onclick=()=>{
        const next=el.nextElementSibling
        if(el===people.firstElementChild && next?.querySelector('.same input').checked)copyLocations(next)
        el.remove()
        update()
      }
      if(!saved && edit?.guests[0]?.surnames)el.querySelector('.same:not(.legacy-toggle) input').checked=false
      if(saved){
        el.querySelector('.same:not(.legacy-toggle) input').checked=false
        el.querySelectorAll('[name]').forEach(x=>{
          if(Object.hasOwn(saved,x.name))x.value=saved[x.name]
        })
        birth.oninput()
        if(saved.surnames){
          el.querySelector('[name=firstSurname]').value=saved.surnames
          const legacy=document.createElement('fieldset')
          legacy.disabled=true
          while(el.children.length>1)legacy.append(el.children[1])
          const toggle=document.createElement('label')
          toggle.className='same legacy-toggle'
          toggle.innerHTML='<input type=checkbox> Actualizar este registro anterior. Revisa los apellidos, los países y la fecha de nacimiento.'
          toggle.firstChild.onchange=e=>{legacy.disabled=!e.target.checked}
          el.append(toggle,legacy)
          el.keepLegacy=()=>legacy.disabled
        }
      }
      if(!saved)for(const card of cards()){
        if(!required(card).some(missing))expand(card,false)
      }
      people.append(el)
      initCountries(el)
      if(saved){
        if(people.children.length>1)expand(el,false)
        return
      }
      update()
      if(people.children.length>1){
        el.scrollIntoView({block:'start'})
        el.querySelector('.fold').focus({preventScroll:true})
      }
    }
    $('#add').onclick=()=>add()
    if(edit){edit.guests.forEach(add);update()}
    else add()
    submit(async d=>{
      const first=read(people.firstElementChild)
      const guests=Array.from(people.children,(el,i)=>{
        if(el.keepLegacy?.())return edit.guests[i]
        const p=read(el)
        if(el.querySelector('.places').disabled)for(const k of locations)p[k]=first[k]
        return p
      })
      try{
        await api('submit',{...auth,guests,purpose:d.purpose,plate:d.plate,groupEdit:!!edit})
      }catch(error){
        if(error.status===400)cards().forEach(card=>expand(card,true))
        if(edit&&error.status===403){
          clearTimeout(expiryTimer)
          receipt('Código inactivo','Contacta a tu anfitrión para solicitar otro código.',false)
          return
        }
        throw error
      }
      if(edit){
        clearTimeout(expiryTimer)
        receipt('Cambios guardados','Tu reserva se actualizó y el código quedó desactivado. Puedes cerrar esta página.')
        return
      }
      if(correction){
        receipt('Corrección recibida','El código ya no está activo.')
        return
      }
      receipt('Envío recibido','Si faltan huéspedes, usa el mismo código para agregarlos. Al completar el grupo se desactiva. Para corregir datos, pide un código nuevo a tu anfitrión.')
    })
  })
}
// Old booking links still work, but the code alone identifies the booking.
if(location.pathname==='/' && /^#[a-f0-9]{32}$/.test(location.hash)){
  history.replaceState(null,'','/booking')
}
if(/^\/booking\/?$/.test(location.pathname))guest()
else list()

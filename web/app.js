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
  residenceCountry:'País de residencia',originCountry:'País de origen',residence:'Ciudad donde vives habitualmente.',
  originCountry:'País desde donde viajas a Armenia para esta estadía.',
  origin:'Ciudad desde donde viajas a Armenia. No es tu lugar de nacimiento.',
  particular:'Registra un permiso particular existente sin cambiar el estado de turista.',
  approved:'Marca esta casilla solo cuando Vecindapp confirme la autorización de turista.'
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
    review(r.booking,r.code)
  })
}
const labels={names:'Nombres',firstSurname:'Primer apellido',birthDate:'Fecha de nacimiento',type:'Tipo de documento',number:'Número de documento',email:'Correo',phone:'Teléfono',residenceCountry:'País de residencia',originCountry:'País de origen',residence:'Ciudad de residencia',origin:'Ciudad de origen'}
function review(b,code){
  main.className=''
  const id=b.id, link=location.origin+'/booking'
  const valid=Date.parse(b.end+'-05:00')>Date.now()
  const active=b.active && valid
  const full=b.guests.length>=b.expected
  const correction=Number.isInteger(b.correction)
  const group=b.groupEdit
  const expires=group?.until.slice(11,16)
  const message=active&&group?'Corrección de reserva · hasta las '+expires+' (Bogotá) · máximo '+group.limit+' huéspedes':!valid?'Estadía finalizada':active?(correction?
    'Corrección para el huésped '+(b.correction+1)+' · un solo envío':
    'Registro abierto hasta completar el grupo o hasta la salida'):
    full?'Registro completo · código desactivado':'Registro cerrado'
  const row=p=>[b.unit,dates(b),p.names,p.firstSurname||p.surnames,p.secondSurname,p.birthDate,p.type,p.number,p.email,p.phone,countryName(p.residenceCountry),p.residence,countryName(p.originCountry),p.origin,b.purpose,b.plate].filter(Boolean).join(' · ')
  main.innerHTML=`<div class=bar><button class=alt id=back>← Reservas</button><button class=alt id=refresh>Actualizar</button></div>
  <section><h1>${esc(b.unit)} · ${esc(b.reference)}</h1><p>${dates(b)}</p>
  <div class=bar><strong>${count(b)}</strong><b>${pending(b)} por ingresar en Vecindapp</b></div>
  <progress value="${b.guests.length}" max="${b.expected}"></progress>
  <p>Motivo · ${esc(b.purpose||'Sin enviar')} &nbsp; Placa · ${esc(b.plate||'—')}</p>
  ${active?`<p>${message}<br>${link}</p>${code?`<p>Código de acceso · <b id=secret>${code}</b><br>Copia el código ahora. Solo se muestra una vez.</p>`:''}`:`<p>${message}</p>`}
  <div class=bar>${active?'<button id=link>Copiar enlace</button>'+(code?'<button id=code class=alt>Copiar código</button><button id=message>Copiar mensaje</button>':'')+'<button class=danger id=revoke>Revocar</button>':''}
  ${valid&&!full?'<button id=renew class=alt>Nuevo código de registro</button>':''}
  ${valid&&b.expected<50?'<button id=extend class=alt>Ampliar grupo</button>':''}
  ${valid&&b.guests.length?'<button id=groupEdit>Corregir reserva</button>':''}</div>
  ${active&&group?'<small>Comparte este código solo con el titular verificado de la reserva.</small>':''}</section>
  <h2>Turista / Huésped</h2>
  ${b.guests.map((p,i)=>`<article><div class=bar><h2>${esc([p.names,p.firstSurname||p.surnames,p.secondSurname].filter(Boolean).join(' '))}</h2><span class="tag ${p.approved?'ok':''}">${p.approved?'Aprobado':'Pendiente en Vecindapp'}</span></div>
  ${p.minor?'<div class=minor>'+minorNote+'</div>':''}
  ${p.surnames?'<p>Registro anterior sin fecha de nacimiento, países ni apellidos separados.</p>':''}
  <p>${esc(row(p))}</p><div class=bar><button>Copiar fila</button>
  ${valid?'<button class="alt correct">Pedir corrección</button>':''}
  <label><input type=checkbox name=particular ${p.particular?'checked':''}> Particular existente</label>${help('particular','Particular')}
  <label><input type=checkbox name=approved ${p.approved?'checked':''}> Turista aprobado</label>${help('approved','Turista')}</div></article>`).join('')}
  ${Array.from({length:b.expected-b.guests.length},(_,i)=>`<div class=row><b>Huésped ${b.guests.length+i+1}</b> <span class="tag wait">Sin enviar</span><br><small>Faltan · ${Object.values(labels).join(', ')}</small></div>`).join('')}
  <button class=danger id=delete>Eliminar reserva</button>`
  $('#back').onclick=list
  $('#refresh').onclick=async()=>{const current=(await api('list')).find(x=>x.id===id);current?review(current):list()}
  if(active){
    $('#link').onclick=()=>copy(link)
    if(code){
      $('#code').onclick=()=>copy(code)
      $('#message').onclick=()=>{
        const instructions=group
          ? `Revisa los datos de tu grupo y guarda los cambios en un solo envío. Puedes registrar hasta ${group.limit} personas en total. Este código privado vence a las ${expires} (hora de Bogotá).`
          : correction
          ? 'Usa este código una sola vez para corregir tus datos. Completa de nuevo el formulario con la información correcta.'
          : 'Antes de llegar a Armenia, registra a todas las personas que se hospedarán contigo. Si ya registraste a alguien, agrega solo a quienes faltan.'
        copy(`¡Hola! 👋\n\n${instructions}\n\n${link}\nCódigo de acceso: ${code}\n\nPor favor, no compartas este código. ¡Gracias!`)
      }
    }
    $('#revoke').onclick=async()=>review((await api('revoke',{id})).booking)
  }
  async function issue(action,fields={}){
    const r=await api(action,{id,...fields})
    review(r.booking,r.code)
    window.scrollTo(0,0)
  }
  if($('#groupEdit')) $('#groupEdit').onclick=()=>{
    const modal=document.createElement('dialog')
    modal.setAttribute('aria-labelledby','editTitle')
    modal.innerHTML=`<form><h2 id=editTitle>Corregir reserva</h2>
      <p>Quien tenga el código podrá ver y editar datos personales de todo el grupo, incluidos documentos y fechas de nacimiento.</p>
      <label>Máximo de huéspedes en total<input type=number name=limit min="${b.expected}" max=50 required value="${b.expected}"></label>
      <p>Para permitir una persona más, aumenta el máximo. Solo cambia el total si se registra.</p>
      <p>El código anterior quedará inactivo. El nuevo permite un envío y vence en 30 minutos o a la salida.</p>
      <label class=same><input type=checkbox required> Verifiqué al titular y autorizo el acceso a los datos del grupo.</label>
      <div class=bar><button type=button class=alt>Cancelar</button><button type=submit>Generar código</button></div></form>`
    document.body.append(modal)
    modal.onclose=()=>modal.remove()
    modal.querySelector('.alt').onclick=()=>modal.close()
    modal.querySelector('form').onsubmit=async e=>{
      e.preventDefault()
      const limit=Number(e.target.elements.limit.value)
      modal.close()
      await issue('group',{limit,confirmDisclosure:true})
    }
    modal.showModal()
  }
  if($('#renew')) $('#renew').onclick=()=>{
    if(confirm('Se invalidará el código anterior. El nuevo solo permite agregar huéspedes pendientes.'))return issue('renew')
  }
  if($('#extend')) $('#extend').onclick=()=>{
    const total=prompt('Nuevo total de huéspedes, incluidos los ya registrados (máximo 50). Se reemplazará el código anterior.',String(b.expected+1))
    if(total!==null)return issue('extend',{expected:Number(total)})
  }
  $('#delete').onclick=async()=>{
    if(confirm('¿Eliminar definitivamente la reserva y todos sus huéspedes?')){
      await api('delete',{id});list()
    }
  }
  document.querySelectorAll('article').forEach((el,index)=>{
    el.querySelector('button').onclick=()=>copy(row(b.guests[index]))
    if(valid)el.querySelector('.correct').onclick=()=>{
      if(confirm('¿Solicitar una corrección para '+el.querySelector('h2').textContent+'? El código anterior dejará de funcionar. Al recibir los datos nuevos, revisa de nuevo la autorización de turista.'))return issue('correct',{index})
    }
    el.onchange=async({target})=>{
      const value=target.checked
      target.checked=!value
      review((await api('status',{id,index,key:target.name,value,revision:b.guests[index].revision||0})).booking)
    }
  })
}
function guest(){
  main.className='narrow'
  main.innerHTML=`<h1>Registro de huéspedes</h1><p>Ingresa el código que recibiste de tu anfitrión.</p>
    <section><form method=post class=access>
    ${input('code','Código de acceso','password','required autocomplete=one-time-code autocapitalize=none spellcheck=false')}
    <button type=submit>Continuar</button>
    </form></section>`
  submit(async({code})=>{
    const auth={code}
    const {expected,arrival,today,countries,purposes,correction,edit}=await api('open',auth)
    main.innerHTML=`<h1>Datos de tu viaje</h1><p>Registra hasta ${expected} personas. Si ya enviaste datos, agrega solo a quienes faltan.</p>
    <form method=post><section><h2>Sobre la estadía</h2><div class=grid>${selectField('purpose','Motivo del viaje',purposes)}${input('plate','Placa (opcional)')}</div>
    <small>El motivo y la placa se guardan con el primer envío.</small></section>
    <div id=people></div><div class=bar><button type=button class=alt id=add>＋ Agregar huésped</button><button type=submit>Enviar registro</button></div></form>`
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
      $('main small').textContent='Guarda todos los cambios en un solo envío antes de las '+edit.until.slice(11,16)+' (hora de Bogotá).'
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
      cancel.className='alt'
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
    function update(){
      $('#add').hidden=people.children.length>=expected
      Array.from(people.children).forEach((el,i)=>{
        el.querySelector('h2').textContent='Huésped '+(i+1)
        el.querySelector('.remove').hidden=people.children.length===1||i<(edit?.guests.length||0)
        el.querySelector('.same:not(.legacy-toggle)').hidden=i===0
        const same=i>0 && el.querySelector('.same:not(.legacy-toggle) input').checked
        const place=el.querySelector('.places')
        place.hidden=place.disabled=same
      })
    }
    function add(saved){
      const el=document.createElement('article')
      el.innerHTML=`<div class=bar><h2></h2><button type=button class="remove danger">Quitar</button></div>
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
      people.append(el)
      initCountries(el)
      update()
      if(!saved&&people.children.length>1)el.querySelector('[name=type]').focus()
    }
    $('#add').onclick=()=>add()
    if(edit)edit.guests.forEach(add)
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
        if(edit&&error.status===403){
          clearTimeout(expiryTimer)
          main.innerHTML='<section><h1>Código inactivo</h1><p>Contacta a tu anfitrión para solicitar otro código.</p></section>'
          return
        }
        throw error
      }
      if(edit){
        clearTimeout(expiryTimer)
        main.innerHTML='<section><h1>Cambios guardados</h1><p>El código ya no está activo. Puedes cerrar esta página.</p></section>'
        return
      }
      if(correction){
        main.innerHTML='<section><h1>Corrección recibida</h1><p>El código ya no está activo.</p></section>'
        return
      }
      main.innerHTML='<section><h1>Envío recibido</h1><p>Al completar el grupo, el código se desactiva. Los documentos repetidos conservan sus datos anteriores. Para hacer cambios, pide un nuevo código a tu anfitrión.</p></section>'
    })
  })
}
// Old booking links still work, but the code alone identifies the booking.
if(location.pathname==='/' && /^#[a-f0-9]{32}$/.test(location.hash)){
  history.replaceState(null,'','/booking')
}
if(/^\/booking\/?$/.test(location.pathname))guest()
else list()

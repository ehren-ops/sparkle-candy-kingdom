/* Fill these in once. Both legal pages read them. Anything still in [brackets] shows highlighted. */
const LEGAL={
  business:'[Business legal name]',
  email:'[Support email]',
  address:'[Street or PO box], Evergreen, Colorado [ZIP]',
  state:'Colorado',
  effective:'December 19, 2026',
  version:'2026-12-19'
};
document.querySelectorAll('[data-fill]').forEach(el=>{
  const v=LEGAL[el.dataset.fill]||'';
  el.textContent=v;
  if(/^\[/.test(v))el.classList.add('ph');
  if(el.dataset.fill==='email'&&!/^\[/.test(v)){const a=document.createElement('a');a.href='mailto:'+v;a.textContent=v;el.textContent='';el.appendChild(a);}
});

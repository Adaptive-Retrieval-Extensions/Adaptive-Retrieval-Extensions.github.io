const pg=document.getElementById('pg'),root=document.documentElement;
const tick=()=>{const p=scrollY/Math.max(1,root.scrollHeight-innerHeight);if(pg)pg.style.width=p*100+'%';root.style.setProperty('--s',Math.min(1,scrollY/innerHeight))};
addEventListener('scroll',tick,{passive:true});tick();
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('v');io.unobserve(e.target)}}),{threshold:.14});
document.querySelectorAll('.r').forEach(x=>io.observe(x));

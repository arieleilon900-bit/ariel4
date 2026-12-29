(function(){
  var WA='972524666175';
  var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('[data-wa]').forEach(function(a){
    a.href='https://wa.me/'+WA+'?text='+encodeURIComponent(a.getAttribute('data-wa'));
    a.target='_blank';a.rel='noopener';
  });

  // header
  var head=document.querySelector('.site-head');
  function onScroll(){ if(head) head.classList.toggle('solid',window.scrollY>40); }
  window.addEventListener('scroll',onScroll,{passive:true});onScroll();
  var burger=document.querySelector('.burger'),menu=document.getElementById('menu');
  if(burger&&menu){burger.addEventListener('click',function(){
    var o=menu.classList.toggle('open');burger.setAttribute('aria-expanded',o);head.classList.toggle('always',o);
  });}

  // reveal
  var io=new IntersectionObserver(function(es){es.forEach(function(e){
    if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}
  });},{threshold:.18,rootMargin:'0px 0px -6% 0px'});
  document.querySelectorAll('.rv,.mask,.mockwrap,.bars,.chan-d').forEach(function(el){io.observe(el);});

  // hero slides
  var hero=document.querySelector('.hero');
  if(hero){
    var slides=[].slice.call(hero.querySelectorAll('.slide')),tabs=[].slice.call(hero.querySelectorAll('.tabs-h button')),cur=-1,timer;
    var DUR=7000;
    function go(i){
      if(i===cur)return;
      slides.forEach(function(s,k){
        var on=k===i;s.classList.toggle('on',on);
        var v=s.querySelector('video');
        if(v){ if(on&&!reduce){v.currentTime=0;var p=v.play();if(p&&p.catch)p.catch(function(){});} else v.pause(); }
      });
      tabs.forEach(function(t,k){t.classList.remove('on');void t.offsetWidth;t.classList.toggle('on',k===i);t.setAttribute('aria-selected',k===i);});
      cur=i;clearTimeout(timer);
      if(!reduce) timer=setTimeout(function(){go((cur+1)%slides.length);},DUR);
    }
    tabs.forEach(function(t,k){t.addEventListener('click',function(){go(k);});});
    hero.style.setProperty('--dur',DUR+'ms');
    go(0);
  }

  // statement words
  document.querySelectorAll('.wr').forEach(function(el){
    function split(node){
      [].slice.call(node.childNodes).forEach(function(n){
        if(n.nodeType===3){
          var frag=document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function(part){
            if(!part)return;
            if(/^\s+$/.test(part)){frag.appendChild(document.createTextNode(part));return;}
            var s=document.createElement('span');s.className='w';s.textContent=part;frag.appendChild(s);
          });
          n.parentNode.replaceChild(frag,n);
        } else if(n.nodeType===1) split(n);
      });
    }
    split(el);
    var ws=el.querySelectorAll('.w');
    if(reduce){ws.forEach(function(w){w.classList.add('on');});return;}
    function upd(){
      var r=el.getBoundingClientRect(),vh=window.innerHeight;
      var p=(vh*0.85-r.top)/(r.height+vh*0.35);p=Math.max(0,Math.min(1,p));
      var n=Math.round(p*ws.length);
      ws.forEach(function(w,i){w.classList.toggle('on',i<n);});
    }
    window.addEventListener('scroll',upd,{passive:true});upd();
  });

  // mood faces: always fully sad or fully happy, never in between at rest
  var band=document.querySelector('.mood-band');
  var faces=[].slice.call(document.querySelectorAll('.face-m'));
  function setMood(svg,m){
    var p=svg.querySelector('.mouth');if(!p)return;
    var y=72,cy=y+m*30;
    p.setAttribute('d','M20 '+y+' Q50 '+cy+' 80 '+y);
  }
  function flip(f,from,to,delay){
    if(f._raf)cancelAnimationFrame(f._raf);clearTimeout(f._t);
    if(reduce){setMood(f,to);return;}
    f._t=setTimeout(function(){var t0=null;f._raf=requestAnimationFrame(function step(ts){
      if(!t0)t0=ts;var k=Math.min(1,(ts-t0)/650),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;
      setMood(f,from+(to-from)*e);if(k<1)f._raf=requestAnimationFrame(step);
    });},delay||0);
  }
  faces.forEach(function(f){setMood(f,-1);});
  var bandFaces=band?[].slice.call(band.querySelectorAll('.face-m')):[];
  if(band){
    var happy=false;
    function moodScroll(){
      var r=band.getBoundingClientRect(),vh=window.innerHeight;
      var run=r.height-vh,p=run>0?(-r.top)/run:(r.top<vh*0.3?1:0);
      var h=p>0.35;
      if(h!==happy){
        happy=h;band.classList.toggle('happy',h);
        bandFaces.forEach(function(f,i){flip(f,h?-1:1,h?1:-1,i*90);});
      }
    }
    window.addEventListener('scroll',moodScroll,{passive:true});window.addEventListener('resize',moodScroll);moodScroll();
  }
  var others=faces.filter(function(f){return bandFaces.indexOf(f)<0;});
  var io2=new IntersectionObserver(function(es){es.forEach(function(e){
    if(!e.isIntersecting)return;io2.unobserve(e.target);
    flip(e.target,-1,1,700+(+e.target.dataset.d||0)*180);
  });},{threshold:.6});
  others.forEach(function(f){io2.observe(f);});

  // typewriter
  document.querySelectorAll('[data-type]').forEach(function(el){
    var words=el.getAttribute('data-type').split('|'),t=el.querySelector('.tw'),wi=0,ci=0,del=false;
    if(reduce){t.textContent=words[0];return;}
    (function tick(){
      var w=words[wi];
      if(!del){ci++;t.textContent=w.slice(0,ci);if(ci===w.length){del=true;return setTimeout(tick,1800);}}
      else{ci--;t.textContent=w.slice(0,ci);if(ci===0){del=false;wi=(wi+1)%words.length;}}
      setTimeout(tick,del?35:85);
    })();
  });

  // mobile bar
  var mbar=document.querySelector('.mbar'),top=document.querySelector('.hero,.p-hero');
  if(mbar){
    if(top){new IntersectionObserver(function(es){mbar.classList.toggle('show',!es[0].isIntersecting);},{threshold:.15}).observe(top);}
    else mbar.classList.add('show');
  }

  // billing
  document.querySelectorAll('[data-bill]').forEach(function(b){b.addEventListener('click',function(){
    var y=b.getAttribute('data-bill')==='year';
    document.querySelectorAll('[data-bill]').forEach(function(x){x.setAttribute('aria-pressed',x===b);});
    document.querySelectorAll('[data-m]').forEach(function(p){
      var m=+p.getAttribute('data-m'),v=y?Math.round(m*10/12):m;
      p.textContent='₪'+v.toLocaleString('en-US');
    });
    document.querySelectorAll('[data-annual-note]').forEach(function(n){n.hidden=!y;});
  });});

  // subnav highlight
  var sub=document.querySelectorAll('.subnav a');
  if(sub.length){
    var map={};sub.forEach(function(a){map[a.getAttribute('href').slice(1)]=a;});
    var so=new IntersectionObserver(function(es){es.forEach(function(e){
      if(e.isIntersecting){sub.forEach(function(a){a.classList.remove('on');});var a=map[e.target.id];if(a)a.classList.add('on');}
    });},{rootMargin:'-40% 0px -55% 0px'});
    document.querySelectorAll('.grp[id]').forEach(function(s){so.observe(s);});
  }

  // service tabs
  var tabs=document.querySelectorAll('.tabs [role=tab]');
  tabs.forEach(function(t){t.addEventListener('click',function(){
    tabs.forEach(function(x){var on=x===t;x.setAttribute('aria-selected',on);
      var pn=document.getElementById(x.getAttribute('aria-controls'));if(pn)pn.hidden=!on;});
  });});
  // open the tab named in the URL (#answer, #brand, #reach, #return)
  function openHash(){var h=location.hash.slice(1),b=document.getElementById('b-'+h);
    if(b){b.click();var t=document.querySelector('.tabs');if(t)setTimeout(function(){t.scrollIntoView({block:'start'});scrollBy(0,-100);},30);}}
  if(tabs.length){openHash();window.addEventListener('hashchange',openHash);}

  // lead form -> WhatsApp
  var f=document.getElementById('lead');
  if(f){f.addEventListener('submit',function(ev){
    ev.preventDefault();var d=new FormData(f);
    var t='היי, השארתי פרטים באתר של A.E Automations\n'+
      'שם: '+(d.get('name')||'')+'\nעסק: '+(d.get('biz')||'')+'\nטלפון: '+(d.get('phone')||'')+
      '\nמה מעניין אותי: '+(d.get('need')||'')+(d.get('note')?'\n'+d.get('note'):'');
    window.open('https://wa.me/'+WA+'?text='+encodeURIComponent(t),'_blank','noopener');
  });}
})();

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

  // mood faces, scroll linked: sad -> happy
  var band=document.querySelector('.mood-band');
  var faces=[].slice.call(document.querySelectorAll('.face-m'));
  function setMood(svg,m){
    var p=svg.querySelector('.mouth');if(!p)return;
    var x1=+svg.dataset.x1||20,x2=+svg.dataset.x2||80,y=+svg.dataset.y||72,tilt=+svg.dataset.tilt||0;
    var y1=y+tilt*(1-m)*0.5,y2=y-tilt*(1-m)*0.5;
    var cy=y+m*30;
    p.setAttribute('d','M'+x1+' '+y1+' Q50 '+cy+' '+x2+' '+y2);
  }
  if(faces.length){
    faces.forEach(function(f){setMood(f,-1);});
    var bandFaces=band?[].slice.call(band.querySelectorAll('.face-m')):[];
    function moodScroll(){
      if(band){
        var r=band.getBoundingClientRect(),vh=window.innerHeight;
        var p=(vh*0.7-r.top)/(r.height*0.75);p=Math.max(0,Math.min(1,p));
        bandFaces.forEach(function(f,i){
          var start=i*0.09,loc=Math.max(0,Math.min(1,(p-start)/0.45));
          setMood(f,-1+2*loc);
        });
        band.classList.toggle('happy',p>0.62);
      }
    }
    if(reduce){faces.forEach(function(f){setMood(f,1);});if(band)band.classList.add('happy');}
    else {window.addEventListener('scroll',moodScroll,{passive:true});moodScroll();}
    // other faces (people photo): turn happy when visible
    var others=faces.filter(function(f){return bandFaces.indexOf(f)<0;});
    var io2=new IntersectionObserver(function(es){es.forEach(function(e){
      if(!e.isIntersecting)return;io2.unobserve(e.target);
      var f=e.target,t0=null,delay=(+f.dataset.d||0)*180;
      if(reduce){setMood(f,1);return;}
      setTimeout(function(){requestAnimationFrame(function step(ts){
        if(!t0)t0=ts;var k=Math.min(1,(ts-t0)/900),e2=1-Math.pow(1-k,3);
        setMood(f,-1+2*e2);if(k<1)requestAnimationFrame(step);
      });},600+delay);
    });},{threshold:.5});
    others.forEach(function(f){io2.observe(f);});
  }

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

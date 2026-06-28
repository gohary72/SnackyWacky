import{initializeApp}from"https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import{getFirestore,collection,doc,setDoc,getDoc,getDocs,deleteDoc,query,orderBy,serverTimestamp,writeBatch,updateDoc,runTransaction}from"https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

const firebaseConfig={
  apiKey:"AIzaSyCsG5Qk3bo6s_Aatw1BbpkATczWIgE23cQ",
  authDomain:"snackywacky.firebaseapp.com",
  projectId:"snackywacky",
  storageBucket:"snackywacky.firebasestorage.app",
  messagingSenderId:"977260056770",
  appId:"1:977260056770:web:36d3428913409525baab5b"
};
const app=initializeApp(firebaseConfig);
const db=getFirestore(app);

// ===== STATE =====
let categories=[],products=[],orders=[],purchases=[],cart=[];
let currentSalesCat='all',currentInvCat='all';
let discountType='pct';
let calMode='today',calYear=new Date().getFullYear(),calMonth=new Date().getMonth();
let rangeStart=null,rangeEnd=null;
let isUnlocked=false,pendingScreen=null,pendingEl=null;
let appPassword='SnackyWacky22';
let searchQuery='';
let shiftStart=null,shiftOrders=[],shiftActive=false;
let compareMode='day';
let currentTheme=localStorage.getItem('sw_theme')||'dark';

const EMOJIS=['🍔','🍕','🌮','🌯','🥪','🍗','🥚','🍳','🥐','🍞','🧆','🥙','🍜','🍝','🍲','🥗','🍱','🍩','🎂','🍰','🧁','🍪','🍫','🍬','🍭','🥤','🧃','☕','🍵','🧋','🥛','💧','🫖','🍹','🧊','🍿','🥜','🍎','🍊','🍋','🍇','🍓','🍉','🫙','🌶️','🥑','🧂'];
const MONTHS=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const DAYS=['أح','إث','ثل','أر','خم','جم','سب'];

// ===== HELPERS =====
function getOrderDate(o){return o.timestamp?.toDate?o.timestamp.toDate():new Date((o.timestamp?.seconds||0)*1000);}
function today0(){const d=new Date();d.setHours(0,0,0,0);return d;}
function addDays(d,n){const r=new Date(d);r.setDate(r.getDate()+n);return r;}
function fmtDate(d){return d.toLocaleDateString('ar-EG');}

// ===== THEME =====
function applyTheme(t){
  currentTheme=t;
  document.body.classList.toggle('light',t==='light');
  localStorage.setItem('sw_theme',t);
  document.getElementById('theme-dark-btn')?.classList.toggle('active',t==='dark');
  document.getElementById('theme-light-btn')?.classList.toggle('active',t==='light');
}

// ===== EMOJI =====
function buildEmojiGrid(sel='🍔'){
  const g=document.getElementById('emoji-grid');g.innerHTML='';
  EMOJIS.forEach(e=>{
    const d=document.createElement('div');
    d.className='emoji-opt'+(e===sel?' selected':'');
    d.textContent=e;
    d.onclick=()=>{g.querySelectorAll('.emoji-opt').forEach(x=>x.classList.remove('selected'));d.classList.add('selected');document.getElementById('prod-emoji').value=e;};
    g.appendChild(d);
  });
}

// ===== PASSWORD =====
async function loadPassword(){
  try{const s=await getDoc(doc(db,'settings','password'));if(s.exists())appPassword=s.data().value;}catch(e){}
}

// ===== LOAD =====
async function loadAll(){
  await loadPassword();
  const[cSnap,pSnap,oSnap,puSnap]=await Promise.all([
    getDocs(collection(db,'categories')),
    getDocs(collection(db,'products')),
    getDocs(query(collection(db,'orders'),orderBy('timestamp','desc'))),
    getDocs(query(collection(db,'purchases'),orderBy('timestamp','desc')))
  ]);
  categories=cSnap.docs.map(d=>({id:d.id,...d.data()}));
  products=pSnap.docs.map(d=>({id:d.id,...d.data()}));
  orders=oSnap.docs.map(d=>({id:d.id,...d.data()}));
  purchases=puSnap.docs.map(d=>({id:d.id,...d.data()}));
  if(!categories.length)await seedDefaults();
}

async function seedDefaults(){
  const cats=[{name:'أكل',hasStock:false,color:'#e76f51',order:1},{name:'مشروبات',hasStock:true,color:'#4cc9f0',order:2},{name:'سناكس',hasStock:true,color:'#f4a261',order:3}];
  for(const c of cats){const r=doc(collection(db,'categories'));await setDoc(r,c);categories.push({id:r.id,...c});}
  const cm={};categories.forEach(c=>{cm[c.name]=c.id;});
  const prods=[
    {name:'قهوة تركي',price:25,cost:10,stock:50,alertQty:10,emoji:'☕',catId:cm['مشروبات'],fav:true,expiry:''},
    {name:'شاي فتلة',price:15,cost:5,stock:100,alertQty:10,emoji:'🍵',catId:cm['مشروبات'],fav:true,expiry:''},
    {name:'بيبسي كانز',price:20,cost:12,stock:48,alertQty:5,emoji:'🥤',catId:cm['مشروبات'],fav:false,expiry:''},
    {name:'اندومي',price:25,cost:10,stock:0,alertQty:5,emoji:'🍜',catId:cm['أكل'],fav:false,expiry:''},
    {name:'مياه معدنية',price:10,cost:4,stock:80,alertQty:10,emoji:'💧',catId:cm['مشروبات'],fav:false,expiry:''},
  ];
  for(const p of prods){const r=doc(collection(db,'products'));await setDoc(r,p);products.push({id:r.id,...p});}
}

// ===== SUMMARIES =====
function renderSummaries(){
  const t=today0();
  const tom=addDays(t,1);

  // Daily
  const todayOrders=orders.filter(o=>{const d=getOrderDate(o);return d>=t&&d<tom;});
  const dBanner=document.getElementById('daily-banner');
  if(todayOrders.length){
    const total=todayOrders.reduce((s,o)=>s+o.total,0);
    const avg=Math.round(total/todayOrders.length);
    dBanner.className='summary-banner daily show';
    dBanner.innerHTML=`<div class="summary-title green">📊 ملخص اليوم</div>
      <div class="summary-stats">
        <div class="summary-stat"><div class="summary-stat-val">${total} ج</div><div class="summary-stat-lbl">المبيعات</div></div>
        <div class="summary-stat"><div class="summary-stat-val">${todayOrders.length}</div><div class="summary-stat-lbl">فواتير</div></div>
        <div class="summary-stat"><div class="summary-stat-val">${avg} ج</div><div class="summary-stat-lbl">متوسط</div></div>
      </div>`;
  }else{dBanner.className='summary-banner daily';}

  // Weekly — show on Monday
  const dayOfWeek=t.getDay();
  const wBanner=document.getElementById('weekly-banner');
  if(dayOfWeek===1){
    const weekStart=addDays(t,-7);
    const weekOrders=orders.filter(o=>{const d=getOrderDate(o);return d>=weekStart&&d<t;});
    if(weekOrders.length){
      const total=weekOrders.reduce((s,o)=>s+o.total,0);
      wBanner.className='summary-banner weekly show';
      wBanner.innerHTML=`<div class="summary-title purple">📅 ملخص الأسبوع الماضي</div>
        <div class="summary-stats">
          <div class="summary-stat"><div class="summary-stat-val">${total} ج</div><div class="summary-stat-lbl">المبيعات</div></div>
          <div class="summary-stat"><div class="summary-stat-val">${weekOrders.length}</div><div class="summary-stat-lbl">فواتير</div></div>
          <div class="summary-stat"><div class="summary-stat-val">${weekOrders.length?Math.round(total/weekOrders.length):0} ج</div><div class="summary-stat-lbl">متوسط</div></div>
        </div>`;
    }
  }else wBanner.className='summary-banner weekly';

  // Monthly — show on 1st
  const mBanner=document.getElementById('monthly-banner');
  if(t.getDate()===1){
    const lastMonth=new Date(t.getFullYear(),t.getMonth()-1,1);
    const thisMonth=new Date(t.getFullYear(),t.getMonth(),1);
    const monthOrders=orders.filter(o=>{const d=getOrderDate(o);return d>=lastMonth&&d<thisMonth;});
    if(monthOrders.length){
      const total=monthOrders.reduce((s,o)=>s+o.total,0);
      mBanner.className='summary-banner monthly show';
      mBanner.innerHTML=`<div class="summary-title orange">🗓️ ملخص الشهر الماضي</div>
        <div class="summary-stats">
          <div class="summary-stat"><div class="summary-stat-val">${total} ج</div><div class="summary-stat-lbl">المبيعات</div></div>
          <div class="summary-stat"><div class="summary-stat-val">${monthOrders.length}</div><div class="summary-stat-lbl">فواتير</div></div>
          <div class="summary-stat"><div class="summary-stat-val">${monthOrders.length?Math.round(total/monthOrders.length):0} ج</div><div class="summary-stat-lbl">متوسط</div></div>
        </div>`;
    }
  }else mBanner.className='summary-banner monthly';
}

// ===== FAVORITES =====
function renderFavorites(){
  const favProds=products.filter(p=>p.fav);
  const sec=document.getElementById('fav-section');
  const scroll=document.getElementById('fav-scroll');
  if(!favProds.length){sec.style.display='none';return;}
  sec.style.display='block';
  scroll.innerHTML=favProds.map(p=>{
    const cat=categories.find(c=>c.id===p.catId);
    const isOut=(cat?.hasStock??true)&&p.stock<=0;
    return`<div class="fav-card${isOut?' out':''}" onclick="SW.addToCart('${p.id}',event)">
      <span class="fav-emoji">${p.emoji||'🍔'}</span>
      <div class="fav-name">${p.name}</div>
      <div class="fav-price">${p.price} ج</div>
    </div>`;
  }).join('');
}

// ===== EXPIRY HELPERS =====
function getExpiryStatus(expiry){
  if(!expiry)return null;
  const exp=new Date(expiry);exp.setHours(0,0,0,0);
  const t=today0();
  const diff=Math.ceil((exp-t)/(1000*60*60*24));
  if(diff<0)return{status:'expired',text:`انتهت منذ ${Math.abs(diff)} يوم`,days:diff};
  if(diff<=7)return{status:'warn',text:`تنتهي خلال ${diff} يوم`,days:diff};
  return{status:'ok',text:`تنتهي ${fmtDate(exp)}`,days:diff};
}

// ===== SALES =====
function renderSalesCats(){
  const el=document.getElementById('sales-cats');
  el.innerHTML=`<div class="cat-tab active" style="background:var(--accent);color:#1a1a2e;" onclick="SW.filterSalesCat('all',this)">الكل</div>`;
  categories.forEach(c=>{
    el.innerHTML+=`<div class="cat-tab" data-color="${c.color||'#f4a261'}" onclick="SW.filterSalesCat('${c.id}',this)">${c.name}</div>`;
  });
}

function renderSalesProducts(){
  const el=document.getElementById('sales-products');
  let list=currentSalesCat==='all'?[...products]:products.filter(p=>p.catId===currentSalesCat);
  if(searchQuery)list=list.filter(p=>p.name.toLowerCase().includes(searchQuery));
  if(!list.length){
    el.innerHTML=`<div class="empty-state" style="grid-column:1/-1"><div class="ei">${searchQuery?'🔍':'📦'}</div><p>${searchQuery?'مفيش نتايج':'مفيش منتجات'}</p></div>`;
    return;
  }
  el.innerHTML=list.map(p=>{
    const cat=categories.find(c=>c.id===p.catId);
    const hs=cat?.hasStock??true;
    const isOut=hs&&p.stock<=0;
    const catColor=cat?.color||'#f4a261';
    const sl=!hs?'':p.stock<=0?'<div class="prod-stock-lbl out">نفدت!</div>':p.stock<=(p.alertQty||10)?`<div class="prod-stock-lbl low">⚠️ ${p.stock}</div>`:`<div class="prod-stock-lbl">${p.stock}</div>`;
    const exp=getExpiryStatus(p.expiry);
    const expLbl=exp&&exp.status!=='ok'?`<div class="prod-expiry-lbl prod-expiry-${exp.status}">${exp.text}</div>`:'';
    return`<div class="product-card${isOut?' out':''}" onclick="SW.addToCart('${p.id}',event)" style="border-color:${catColor}33;">
      ${p.fav?'<span class="fav-star">⭐</span>':''}
      <span class="prod-emoji">${p.emoji||'🍔'}</span>
      <div class="prod-name">${p.name}</div>
      <div class="prod-price-badge" style="background:${catColor};color:#1a1a2e;">${p.price} ج</div>
      ${sl}${expLbl}
    </div>`;
  }).join('');
}

function renderCart(){
  const body=document.getElementById('cart-body');
  if(!cart.length){
    body.innerHTML='<div class="cart-empty">اضغط على أي منتج لإضافته</div>';
    document.getElementById('cart-count').textContent='0';
    document.getElementById('cart-subtotal').textContent='0';
    document.getElementById('cart-total').textContent='0';
    return;
  }
  body.innerHTML=cart.map((item,i)=>`
    <div class="cart-item">
      <span style="font-size:20px;">${item.emoji}</span>
      <div class="cart-item-info">
        <div class="cart-item-name">${item.name}</div>
        <div class="cart-item-sub">${item.price} ج × ${item.qty} = ${item.price*item.qty} ج</div>
      </div>
      <div class="cart-qty">
        <button class="qty-btn" onclick="SW.changeQty(${i},-1)">−</button>
        <span class="qty-num">${item.qty}</span>
        <button class="qty-btn" onclick="SW.changeQty(${i},1)">+</button>
      </div>
    </div>`).join('');
  const count=cart.reduce((s,i)=>s+i.qty,0);
  const countEl=document.getElementById('cart-count');
  countEl.textContent=count;
  countEl.classList.add('bump');
  setTimeout(()=>countEl.classList.remove('bump'),200);
  renderCartTotals();
}

function renderCartTotals(){
  const sub=cart.reduce((s,i)=>s+i.price*i.qty,0);
  const disc=getDiscountAmount(sub);
  document.getElementById('cart-subtotal').textContent=sub;
  document.getElementById('cart-total').textContent=Math.max(0,Math.round((sub-disc)*100)/100);
}

function getDiscountAmount(sub){
  const val=parseFloat(document.getElementById('discount-val').value)||0;
  return discountType==='pct'?Math.min(sub,sub*val/100):Math.min(sub,val);
}

// ===== STOCK ALERTS =====
function checkStockAlerts(){
  const alerts=products.filter(p=>{
    const cat=categories.find(c=>c.id===p.catId);
    if(!(cat?.hasStock??true))return false;
    const threshold=p.alertQty||10;
    return p.stock<=threshold&&p.stock>0;
  });
  const outOfStock=products.filter(p=>{const cat=categories.find(c=>c.id===p.catId);return (cat?.hasStock??true)&&p.stock<=0;});
  const dot=document.getElementById('inv-dot');
  if(alerts.length||outOfStock.length){
    dot?.classList.add('show');
    if(typeof Notification!=='undefined'&&Notification.permission==='granted'){
      try{
        outOfStock.forEach(p=>{
          new Notification('SnackyWacky 📦',{body:`${p.emoji} ${p.name} نفدت من المخزن!`});
        });
      }catch(e){}
    }
  }else dot?.classList.remove('show');
}

// ===== COMPARE =====
function renderCompare(){
  const t=today0();
  let periods=[];
  if(compareMode==='day'){
    periods=[
      {label:'اليوم',from:t,to:addDays(t,1)},
      {label:'أمس',from:addDays(t,-1),to:t},
      {label:'قبل أمس',from:addDays(t,-2),to:addDays(t,-1)},
    ];
  }else if(compareMode==='week'){
    const weekStart=addDays(t,-t.getDay());
    periods=[
      {label:'هذا الأسبوع',from:weekStart,to:addDays(t,1)},
      {label:'الأسبوع الماضي',from:addDays(weekStart,-7),to:weekStart},
      {label:'قبله',from:addDays(weekStart,-14),to:addDays(weekStart,-7)},
    ];
  }else{
    const m1Start=new Date(t.getFullYear(),t.getMonth(),1);
    const m2Start=new Date(t.getFullYear(),t.getMonth()-1,1);
    const m3Start=new Date(t.getFullYear(),t.getMonth()-2,1);
    periods=[
      {label:MONTHS[t.getMonth()],from:m1Start,to:addDays(t,1)},
      {label:MONTHS[(t.getMonth()-1+12)%12],from:m2Start,to:m1Start},
      {label:MONTHS[(t.getMonth()-2+12)%12],from:m3Start,to:m2Start},
    ];
  }
  const data=periods.map(p=>{
    const filtered=orders.filter(o=>{const d=getOrderDate(o);return d>=p.from&&d<p.to;});
    const total=filtered.reduce((s,o)=>s+o.total,0);
    return{...p,total,count:filtered.length,avg:filtered.length?Math.round(total/filtered.length):0};
  });
  const grid=document.getElementById('compare-grid');
  if(!grid)return;
  grid.innerHTML=data.slice(0,2).map((d,i)=>{
    const other=data[i===0?1:0];
    const diff=d.total-other.total;
    const pct=other.total?Math.abs(Math.round(diff/other.total*100)):0;
    const diffClass=diff>0?'up':diff<0?'down':'same';
    const diffText=diff>0?`▲ أعلى بـ ${pct}%`:diff<0?`▼ أقل بـ ${pct}%`:'متساوي';
    return`<div class="compare-card">
      <div class="compare-card-title">${d.label}</div>
      <div class="compare-stat"><span>المبيعات</span><strong>${d.total} ج</strong></div>
      <div class="compare-stat"><span>الفواتير</span><strong>${d.count}</strong></div>
      <div class="compare-stat"><span>المتوسط</span><strong>${d.avg} ج</strong></div>
      ${i===0?`<div class="compare-diff ${diffClass}">${diffText}</div>`:''}
    </div>`;
  }).join('');
}

// ===== CALENDAR =====
function renderCalendar(){
  document.getElementById('cal-month-label').textContent=`${MONTHS[calMonth]} ${calYear}`;
  const grid=document.getElementById('cal-grid');
  grid.innerHTML=DAYS.map(d=>`<div class="cal-day-name">${d}</div>`).join('');
  const first=new Date(calYear,calMonth,1).getDay();
  const days=new Date(calYear,calMonth+1,0).getDate();
  const t=today0();
  for(let i=0;i<first;i++)grid.innerHTML+=`<div class="cal-day empty"></div>`;
  for(let d=1;d<=days;d++){
    const date=new Date(calYear,calMonth,d);date.setHours(0,0,0,0);
    const isT=date.getTime()===t.getTime();
    const isSel=(rangeStart&&date.getTime()===rangeStart.getTime())||(rangeEnd&&date.getTime()===rangeEnd.getTime());
    const inR=rangeStart&&rangeEnd&&date>rangeStart&&date<rangeEnd;
    const cls=['cal-day',isT?'today':'',isSel?'selected':'',inR?'in-range':''].filter(Boolean).join(' ');
    grid.innerHTML+=`<div class="${cls}" onclick="SW.calClick(${calYear},${calMonth},${d})">${d}</div>`;
  }
  const lbl=document.getElementById('cal-range-label');
  if(rangeStart&&rangeEnd)lbl.textContent=`من ${fmtDate(rangeStart)} إلى ${fmtDate(rangeEnd)}`;
  else if(rangeStart)lbl.textContent=`${fmtDate(rangeStart)} — اختار يوم تاني للنطاق`;
  else lbl.textContent='اضغط على يوم لتحديده';
}

function getDateRange(){
  const t=today0();const tom=addDays(t,1);
  if(calMode==='today')return{from:t,to:tom};
  if(calMode==='yesterday')return{from:addDays(t,-1),to:t};
  if(calMode==='week')return{from:addDays(t,-6),to:tom};
  if(calMode==='month')return{from:new Date(t.getFullYear(),t.getMonth(),1),to:tom};
  if(calMode==='custom'&&rangeStart){
    const f=new Date(rangeStart);
    const to=rangeEnd?new Date(rangeEnd):new Date(rangeStart);
    to.setDate(to.getDate()+1);
    return{from:f,to};
  }
  return{from:t,to:tom};
}

// ===== REPORTS =====
function renderReports(){
  const{from,to}=getDateRange();
  const filtered=orders.filter(o=>{const d=getOrderDate(o);return d>=from&&d<to;});
  const totalSales=filtered.reduce((s,o)=>s+o.total,0);
  const totalDisc=filtered.reduce((s,o)=>s+(o.discountAmount||0),0);
  const avg=filtered.length?Math.round(totalSales/filtered.length):0;
  const filtPurch=purchases.filter(p=>{const d=getOrderDate(p);return d>=from&&d<to;});
  const totalCost=filtPurch.reduce((s,p)=>s+p.cost,0);
  const profit=totalSales-totalCost;
  const pc={};filtered.forEach(o=>o.items?.forEach(i=>{pc[i.name]=(pc[i.name]||0)+i.qty;}));
  document.getElementById('rep-sales').textContent=totalSales+' ج';
  document.getElementById('rep-orders').textContent=filtered.length;
  document.getElementById('rep-avg').textContent=avg+' ج';
  document.getElementById('rep-disc').textContent=totalDisc+' ج';
  document.getElementById('rep-cost').textContent=totalCost+' ج';
  document.getElementById('rep-profit').textContent=profit+' ج';
  const top5=Object.entries(pc).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const maxV=top5[0]?.[1]||1;
  document.getElementById('top-chart').innerHTML=top5.length?top5.map(([n,q])=>`
    <div class="chart-row">
      <div class="chart-lbl">${n}</div>
      <div class="chart-bg"><div class="chart-fill" style="width:${(q/maxV*100).toFixed(0)}%"></div></div>
      <div class="chart-val">${q}×</div>
    </div>`).join(''):'<div class="empty-state"><p>مفيش بيانات</p></div>';
  renderCompare();
  const log=document.getElementById('orders-log');
  if(!filtered.length){log.innerHTML='<div class="empty-state"><div class="ei">🧾</div><p>مفيش فواتير في الفترة دي</p></div>';return;}
  log.innerHTML=filtered.map(o=>{
    const d=getOrderDate(o);
    const items=o.items?.map(i=>`${i.emoji||''}${i.name}(${i.qty})`).join(' · ')||'';
    return`<div class="order-card">
      <div class="order-top"><span class="order-date">${d.toLocaleString('ar-EG')}</span></div>
      <div class="order-items-txt">${items}</div>
      ${o.note?`<div class="order-note">📝 ${o.note}</div>`:''}
      ${o.discountAmount>0?`<div class="order-discount-txt">خصم: ${o.discountAmount} ج</div>`:''}
      <div class="order-total-txt">${o.total} جنيه</div>
    </div>`;
  }).join('');
}

// ===== INVENTORY =====
function renderInvCats(){
  const el=document.getElementById('inv-cats');
  el.innerHTML=`<div class="cat-tab active" style="background:var(--accent);color:#1a1a2e;" onclick="SW.filterInvCat('all',this)">الكل</div>`;
  categories.forEach(c=>{
    el.innerHTML+=`<div class="cat-tab" data-color="${c.color||'#f4a261'}" onclick="SW.filterInvCat('${c.id}',this)">${c.name}</div>`;
  });
}

function renderInventory(){
  // Expiry alerts
  const expiredProds=products.filter(p=>p.expiry&&getExpiryStatus(p.expiry)?.status!=='ok');
  const expiryAlertEl=document.getElementById('expiry-alert');
  if(expiredProds.length){
    expiryAlertEl.classList.add('show');
    document.getElementById('expiry-alert-list').innerHTML=expiredProds.map(p=>{
      const s=getExpiryStatus(p.expiry);
      return`<div class="low-stock-alert-item">${s.status==='expired'?'🔴':'🟡'} ${p.emoji} ${p.name} — ${s.text}</div>`;
    }).join('');
  }else expiryAlertEl.classList.remove('show');

  // Stock alerts
  const alertQty=p=>p.alertQty||10;
  const lowProds=products.filter(p=>{const cat=categories.find(c=>c.id===p.catId);return cat?.hasStock&&p.stock>0&&p.stock<=alertQty(p);});
  const outProds=products.filter(p=>{const cat=categories.find(c=>c.id===p.catId);return cat?.hasStock&&p.stock<=0;});
  const alertEl=document.getElementById('low-stock-alert');
  if(lowProds.length||outProds.length){
    alertEl.classList.add('show');
    document.getElementById('low-stock-list').innerHTML=[
      ...outProds.map(p=>`<div class="low-stock-alert-item">🔴 ${p.emoji} ${p.name} — نفدت!</div>`),
      ...lowProds.map(p=>`<div class="low-stock-alert-item">🟡 ${p.emoji} ${p.name} — متبقي ${p.stock} (تنبيه عند ${alertQty(p)})</div>`)
    ].join('');
  }else alertEl.classList.remove('show');

  const el=document.getElementById('inv-list');
  let list=currentInvCat==='all'?products:products.filter(p=>p.catId===currentInvCat);
  if(!list.length){el.innerHTML='<div class="empty-state"><div class="ei">📦</div><p>مفيش منتجات</p></div>';return;}
  el.innerHTML=list.map(p=>{
    const cat=categories.find(c=>c.id===p.catId);const hs=cat?.hasStock??true;
    const catColor=cat?.color||'#f4a261';
    let badge=hs?(p.stock<=0?'<span class="inv-stock-badge badge-out">نفدت</span>':p.stock<=(p.alertQty||10)?`<span class="inv-stock-badge badge-low">⚠️ ${p.stock}</span>`:`<span class="inv-stock-badge badge-ok">${p.stock}</span>`):'<span class="inv-stock-badge badge-nostock">بلا ستوك</span>';
    const ctrl=hs?`<div class="stock-ctrl"><button class="stock-ctrl-btn" onclick="SW.changeStock('${p.id}',-1)">−</button><span class="stock-ctrl-num" onclick="SW.openStockModal('${p.id}')">${p.stock}</span><button class="stock-ctrl-btn" onclick="SW.changeStock('${p.id}',1)">+</button></div>`:'';
    const exp=getExpiryStatus(p.expiry);
    const expHtml=exp?`<div class="inv-expiry ${exp.status}">📅 ${exp.text}</div>`:'';
    return`<div class="inv-item" style="border-right:3px solid ${catColor};">
      <span class="inv-item-emoji">${p.emoji||'🍔'}</span>
      <div class="inv-item-info">
        <div class="inv-item-name">${p.name}${p.fav?' ⭐':''}</div>
        <div class="inv-item-meta">${cat?.name||'—'} · بيع: ${p.price}ج${p.cost?` · شراء: ${p.cost}ج`:''}</div>
        ${badge}${expHtml}
      </div>
      <div class="inv-item-actions">
        ${ctrl}
        <div style="display:flex;gap:4px;">
          <button class="btn-icon btn-icon-blue" onclick="SW.editProduct('${p.id}')">✏️</button>
          <button class="btn-icon btn-icon-red" onclick="SW.deleteProduct('${p.id}')">🗑️</button>
        </div>
      </div>
    </div>`;
  }).join('');
  checkStockAlerts();
}

// ===== ADMIN =====
function renderAdminStats(){
  const total=orders.reduce((s,o)=>s+o.total,0);
  const totalCost=purchases.reduce((s,p)=>s+p.cost,0);
  document.getElementById('admin-stats').innerHTML=`
    <div class="admin-stats-row"><span>📦 المنتجات</span><strong>${products.length}</strong></div>
    <div class="admin-stats-row"><span>🗂️ الكاتيجوريز</span><strong>${categories.length}</strong></div>
    <div class="admin-stats-row"><span>🧾 إجمالي الفواتير</span><strong>${orders.length}</strong></div>
    <div class="admin-stats-row"><span>💰 إجمالي المبيعات</span><strong>${total} ج</strong></div>
    <div class="admin-stats-row"><span>🛍️ إجمالي المشتريات</span><strong>${totalCost} ج</strong></div>
    <div class="admin-stats-row"><span>📈 الربح الإجمالي</span><strong>${total-totalCost} ج</strong></div>`;
}

// ===== PUBLIC API =====
const SW={
  // Password
  checkPassword(){
    const val=document.getElementById('lock-input').value;
    if(val===appPassword){
      isUnlocked=true;
      document.getElementById('lock-screen').classList.remove('show');
      if(pendingScreen&&pendingEl){this.switchScreen(pendingScreen,pendingEl);pendingScreen=null;pendingEl=null;}
    }else{
      document.getElementById('lock-error').textContent='❌ باسورد غلط، حاول تاني';
      const inp=document.getElementById('lock-input');
      inp.value='';inp.classList.add('shake');
      setTimeout(()=>inp.classList.remove('shake'),400);
    }
  },
  navProtected(screen,el){
    if(isUnlocked){this.switchScreen(screen,el);return;}
    pendingScreen=screen;pendingEl=el;
    document.getElementById('lock-input').value='';
    document.getElementById('lock-error').textContent='';
    document.getElementById('lock-screen').classList.add('show');
    setTimeout(()=>document.getElementById('lock-input').focus(),300);
  },
  cancelLock(){
    pendingScreen=null;pendingEl=null;
    document.getElementById('lock-input').value='';
    document.getElementById('lock-error').textContent='';
    document.getElementById('lock-screen').classList.remove('show');
  },
  lockAll(){
    isUnlocked=false;
    this.switchScreen('sales',document.getElementById('nav-sales'));
    showToast('🔒 تم القفل','success');
  },
  async changePassword(){
    const old=document.getElementById('old-pass').value;
    const nw=document.getElementById('new-pass').value;
    const conf=document.getElementById('confirm-pass').value;
    if(old!==appPassword){showToast('الباسورد الحالي غلط!','error');return;}
    if(!nw||nw.length<4){showToast('الباسورد قصير جداً!','error');return;}
    if(nw!==conf){showToast('الباسورد مش متطابق!','error');return;}
    await setDoc(doc(db,'settings','password'),{value:nw});
    appPassword=nw;
    ['old-pass','new-pass','confirm-pass'].forEach(id=>document.getElementById(id).value='');
    showToast('✅ تم تغيير الباسورد','success');
  },

  // Theme
  setTheme(t){applyTheme(t);},

  // Search
  onSearch(){
    searchQuery=document.getElementById('search-input').value.trim().toLowerCase();
    renderSalesProducts();
  },

  // Cats filter
  filterSalesCat(id,el){
    currentSalesCat=id;
    document.querySelectorAll('#sales-cats .cat-tab').forEach(t=>{t.classList.remove('active');t.style.cssText='';});
    el.classList.add('active');
    const col=el.dataset.color||'var(--accent)';
    el.style.background=col;el.style.color='#1a1a2e';el.style.borderColor=col;
    searchQuery='';document.getElementById('search-input').value='';
    renderSalesProducts();
  },
  filterInvCat(id,el){
    currentInvCat=id;
    document.querySelectorAll('#inv-cats .cat-tab').forEach(t=>{t.classList.remove('active');t.style.cssText='';});
    el.classList.add('active');
    const col=el.dataset.color||'var(--accent)';
    el.style.background=col;el.style.color='#1a1a2e';el.style.borderColor=col;
    renderInventory();
  },

  // Cart
  addToCart(prodId,ev){
    const prod=products.find(p=>p.id===prodId);if(!prod)return;
    const cat=categories.find(c=>c.id===prod.catId);const hs=cat?.hasStock??true;
    if(hs&&prod.stock<=0){showToast('نفدت الكمية!','error');return;}
    const ex=cart.find(i=>i.prodId===prodId);
    if(ex){if(hs&&ex.qty>=prod.stock){showToast('وصلت للحد الأقصى!','error');return;}ex.qty++;}
    else cart.push({prodId,name:prod.name,price:prod.price,cost:prod.cost||0,qty:1,emoji:prod.emoji||'🍔'});
    // Cart add animation - flies DOWN to cart
    if(ev){
      const rect=ev.currentTarget?.getBoundingClientRect?.();
      const startX=rect?rect.left+rect.width/2:ev.clientX||100;
      const startY=rect?rect.top+rect.height/2:ev.clientY||100;
      // Target: bottom nav cart icon
      const navH=window.innerHeight-34;
      const targetX=window.innerWidth*0.125;

      const anim=document.createElement('div');
      anim.textContent=prod.emoji||'🍔';
      anim.style.cssText=`
        position:fixed;
        font-size:32px;
        pointer-events:none;
        z-index:3000;
        top:${startY}px;
        left:${startX}px;
        transform:translate(-50%,-50%) scale(1);
        transition:none;
        filter:drop-shadow(0 4px 12px rgba(244,162,97,0.6));
      `;
      document.body.appendChild(anim);

      // Animate with keyframes - arc down to cart
      anim.animate([
        {
          top:`${startY}px`,
          left:`${startX}px`,
          transform:'translate(-50%,-50%) scale(1.3)',
          opacity:1,
          fontSize:'32px'
        },
        {
          top:`${startY+80}px`,
          left:`${startX+(targetX-startX)*0.5}px`,
          transform:'translate(-50%,-50%) scale(1)',
          opacity:0.9,
          fontSize:'28px'
        },
        {
          top:`${navH}px`,
          left:`${targetX}px`,
          transform:'translate(-50%,-50%) scale(0.15)',
          opacity:0,
          fontSize:'10px'
        }
      ],{
        duration:600,
        easing:'cubic-bezier(0.4,0,0.2,1)',
        fill:'forwards'
      }).onfinish=()=>anim.remove();

      // Pulse effect on card
      if(ev.currentTarget){
        ev.currentTarget.animate([
          {transform:'scale(1)'},
          {transform:'scale(0.9)'},
          {transform:'scale(1.05)'},
          {transform:'scale(1)'}
        ],{duration:300,easing:'ease'});
      }
    }
    renderCart();
  },
  changeQty(idx,ch){
    const item=cart[idx];const prod=products.find(p=>p.id===item.prodId);
    const cat=categories.find(c=>c.id===prod?.catId);const hs=cat?.hasStock??true;
    if(ch>0&&hs&&item.qty>=prod.stock){showToast('مفيش كمية كافية!','error');return;}
    item.qty+=ch;if(item.qty<=0)cart.splice(idx,1);renderCart();
  },
  setDiscountType(type){
    discountType=type;
    document.getElementById('disc-pct-btn').classList.toggle('active',type==='pct');
    document.getElementById('disc-egp-btn').classList.toggle('active',type==='egp');
    renderCartTotals();
  },
  renderCartTotals(){renderCartTotals();},
  async checkout(){
    if(!cart.length){showToast('السلة فاضية!','error');return;}
    const sub=cart.reduce((s,i)=>s+i.price*i.qty,0);
    const discountAmount=Math.round(getDiscountAmount(sub)*100)/100;
    const total=Math.max(0,sub-discountAmount);
    const note=document.getElementById('order-note').value.trim();
    // Use transactions for concurrent-safe stock deduction
    const stockItems=cart.filter(item=>{
      const prod=products.find(p=>p.id===item.prodId);
      const cat=categories.find(c=>c.id===prod?.catId);
      return cat?.hasStock&&prod;
    });

    let failed=false;
    try{
      await runTransaction(db,async(transaction)=>{
        // Read all stock values first
        const snapshots=await Promise.all(
          stockItems.map(item=>transaction.get(doc(db,'products',item.prodId)))
        );
        // Validate stock
        for(let i=0;i<stockItems.length;i++){
          const snap=snapshots[i];
          const currentStock=snap.data()?.stock||0;
          if(currentStock<stockItems[i].qty){
            failed=true;
            throw new Error(`${stockItems[i].name} مش فيه كمية كافية!`);
          }
        }
        // Deduct stock
        for(let i=0;i<stockItems.length;i++){
          const snap=snapshots[i];
          const currentStock=snap.data()?.stock||0;
          const newStock=currentStock-stockItems[i].qty;
          transaction.update(doc(db,'products',stockItems[i].prodId),{stock:newStock});
          // Update local state
          const prod=products.find(p=>p.id===stockItems[i].prodId);
          if(prod)prod.stock=newStock;
        }
      });
    }catch(e){
      if(failed){showToast(e.message,'error');}
      else{showToast('خطأ في الاتصال، حاول تاني','error');}
      return;
    }

    // Save order separately
    const oRef=doc(collection(db,'orders'));
    const oData={items:cart.map(i=>({name:i.name,qty:i.qty,price:i.price,emoji:i.emoji,cost:i.cost||0})),subtotal:sub,discountAmount,discountType,total,note,timestamp:serverTimestamp()};
    await setDoc(oRef,oData);
    const newOrder={id:oRef.id,...oData,timestamp:{toDate:()=>new Date()}};
    orders.unshift(newOrder);if(shiftActive)shiftOrders.unshift(newOrder);
    // Show success screen
    document.getElementById('sc-total').textContent=total+' ج';
    document.getElementById('sc-items').textContent=cart.map(i=>`${i.emoji} ${i.name} × ${i.qty}`).join('\n');
    document.getElementById('checkout-success').classList.add('show');
    setTimeout(()=>document.getElementById('checkout-success').classList.remove('show'),4000);
    cart=[];
    document.getElementById('discount-val').value='0';
    document.getElementById('order-note').value='';
    renderCart();renderSalesProducts();renderFavorites();renderInventory();renderSummaries();
  },

  // Shift
  openShiftModal(){
    if(!isUnlocked){this.navProtected('__shift__',null);return;}
    // Show start view if shift not active
    const startView=document.getElementById('shift-start-view');
    const activeView=document.getElementById('shift-active-view');
    if(!shiftActive){
      startView.style.display='block';activeView.style.display='none';
    }else{
      startView.style.display='none';activeView.style.display='block';
      const total=shiftOrders.reduce((s,o)=>s+o.total,0);
      const disc=shiftOrders.reduce((s,o)=>s+(o.discountAmount||0),0);
      const avg=shiftOrders.length?Math.round(total/shiftOrders.length):0;
      const pc={};shiftOrders.forEach(o=>o.items?.forEach(i=>{pc[i.name]=(pc[i.name]||0)+i.qty;}));
      const top=Object.entries(pc).sort((a,b)=>b[1]-a[1])[0];
      document.getElementById('shift-total').textContent=total+' ج';
      document.getElementById('shift-orders').textContent=shiftOrders.length;
      document.getElementById('shift-avg').textContent=avg+' ج';
      document.getElementById('shift-disc').textContent=disc+' ج';
      document.getElementById('shift-top').textContent=top?top[0]:'—';
      const dur=Math.round((new Date()-shiftStart)/60000);
      const hrs=Math.floor(dur/60),mins=dur%60;
      document.getElementById('shift-time').textContent=`بدأ الشيفت منذ ${hrs>0?hrs+' ساعة و':''}${mins} دقيقة`;
    }
    document.getElementById('shift-modal').classList.add('open');
  },
  startShift(){
    shiftActive=true;shiftStart=new Date();shiftOrders=[];
    updateShiftBadge();
    this.closeModal('shift-modal');
    showToast('✅ بدأ الشيفت!','success');
  },
  endShift(){
    shiftActive=false;shiftOrders=[];shiftStart=null;
    updateShiftBadge();
    this.closeModal('shift-modal');
    showToast('✅ تم إنهاء الشيفت','success');
  },

  // Inventory
  async changeStock(id,ch){
    const prod=products.find(p=>p.id===id);if(!prod)return;
    const newStock=Math.max(0,prod.stock+ch);prod.stock=newStock;
    await updateDoc(doc(db,'products',id),{stock:newStock});
    renderInventory();renderSalesProducts();renderFavorites();
  },
  openStockModal(id){
    const prod=products.find(p=>p.id===id);if(!prod)return;
    document.getElementById('stock-modal-title').textContent=`كمية: ${prod.emoji} ${prod.name}`;
    document.getElementById('stock-new-val').value=prod.stock;
    document.getElementById('stock-edit-id').value=id;
    document.getElementById('stock-modal').classList.add('open');
  },
  async saveStockDirect(){
    const id=document.getElementById('stock-edit-id').value;
    const val=parseInt(document.getElementById('stock-new-val').value)||0;
    const prod=products.find(p=>p.id===id);if(!prod)return;
    prod.stock=val;await updateDoc(doc(db,'products',id),{stock:val});
    this.closeModal('stock-modal');renderInventory();renderSalesProducts();showToast('✅ تم تعديل الكمية','success');
  },

  // Product Modal
  openProductModal(editId=null){
    const sel=document.getElementById('prod-cat');
    sel.innerHTML=categories.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
    document.getElementById('prod-modal-title').textContent=editId?'تعديل المنتج':'منتج جديد';
    document.getElementById('prod-edit-id').value=editId||'';
    if(editId){
      const p=products.find(x=>x.id===editId);
      document.getElementById('prod-name').value=p.name;
      document.getElementById('prod-price').value=p.price;
      document.getElementById('prod-cost').value=p.cost||'';
      document.getElementById('prod-stock').value=p.stock||0;
      document.getElementById('prod-cat').value=p.catId;
      document.getElementById('prod-emoji').value=p.emoji||'🍔';
      document.getElementById('prod-fav').checked=p.fav||false;
      document.getElementById('prod-alert-qty').value=p.alertQty||10;
      document.getElementById('prod-expiry').value=p.expiry||'';
      buildEmojiGrid(p.emoji||'🍔');
    }else{
      ['prod-name','prod-price','prod-cost','prod-stock','prod-expiry'].forEach(id=>document.getElementById(id).value='');
      document.getElementById('prod-fav').checked=false;
      document.getElementById('prod-alert-qty').value=10;
      buildEmojiGrid('🍔');
    }
    this.onProdCatChange();
    document.getElementById('product-modal').classList.add('open');
  },
  onProdCatChange(){
    const cat=categories.find(c=>c.id===document.getElementById('prod-cat').value);
    const hs=cat?.hasStock??true;
    document.getElementById('stock-group').style.display=hs?'block':'none';
    document.getElementById('alert-group').style.display=hs?'block':'none';
  },
  editProduct(id){this.openProductModal(id);},
  async saveProduct(){
    const name=document.getElementById('prod-name').value.trim();
    const price=parseFloat(document.getElementById('prod-price').value);
    const cost=parseFloat(document.getElementById('prod-cost').value)||0;
    const catId=document.getElementById('prod-cat').value;
    const emoji=document.getElementById('prod-emoji').value;
    const fav=document.getElementById('prod-fav').checked;
    const alertQty=parseInt(document.getElementById('prod-alert-qty').value)||10;
    const expiry=document.getElementById('prod-expiry').value||'';
    const editId=document.getElementById('prod-edit-id').value;
    const cat=categories.find(c=>c.id===catId);
    const stock=cat?.hasStock?parseInt(document.getElementById('prod-stock').value)||0:0;
    if(!name||isNaN(price)||!catId){showToast('ادخل البيانات كلها!','error');return;}
    const data={name,price,cost,catId,emoji,stock,fav,alertQty,expiry};
    if(editId){await setDoc(doc(db,'products',editId),data);const idx=products.findIndex(p=>p.id===editId);products[idx]={id:editId,...data};}
    else{const r=doc(collection(db,'products'));await setDoc(r,data);products.push({id:r.id,...data});}
    this.closeModal('product-modal');
    updateShiftBadge();renderSalesCats();renderSalesProducts();renderFavorites();renderInvCats();renderInventory();
    showToast('✅ تم حفظ المنتج','success');
  },
  async deleteProduct(id){
    if(!confirm('تحذف المنتج ده؟'))return;
    await deleteDoc(doc(db,'products',id));products=products.filter(p=>p.id!==id);
    renderSalesProducts();renderFavorites();renderInventory();showToast('تم الحذف','success');
  },

  // Category Modal
  openCatModal(){renderCatsList();document.getElementById('cat-modal').classList.add('open');},
  selectColor(el){
    document.querySelectorAll('.color-dot').forEach(d=>d.classList.remove('selected'));
    el.classList.add('selected');document.getElementById('cat-color').value=el.dataset.color;
  },
  async saveCategory(){
    const name=document.getElementById('cat-name').value.trim();
    const hasStock=document.getElementById('cat-has-stock').checked;
    const color=document.getElementById('cat-color').value;
    if(!name){showToast('ادخل اسم الكاتيجوري!','error');return;}
    const r=doc(collection(db,'categories'));
    await setDoc(r,{name,hasStock,color,order:categories.length+1});
    categories.push({id:r.id,name,hasStock,color});
    document.getElementById('cat-name').value='';
    renderCatsList();renderSalesCats();renderInvCats();showToast('✅ تمت الإضافة','success');
  },
  async deleteCat(id){
    if(!confirm('تحذف الكاتيجوري دي؟'))return;
    await deleteDoc(doc(db,'categories',id));categories=categories.filter(c=>c.id!==id);
    renderCatsList();renderSalesCats();renderInvCats();showToast('تم الحذف','success');
  },

  // Purchase
  openPurchaseModal(){
    const sel=document.getElementById('purchase-prod');
    sel.innerHTML=products.filter(p=>{const cat=categories.find(c=>c.id===p.catId);return cat?.hasStock??true;}).map(p=>`<option value="${p.id}">${p.emoji} ${p.name}</option>`).join('');
    document.getElementById('purchase-qty').value='';document.getElementById('purchase-cost').value='';
    renderPurchaseLog();document.getElementById('purchase-modal').classList.add('open');
  },
  async savePurchase(){
    const prodId=document.getElementById('purchase-prod').value;
    const qty=parseInt(document.getElementById('purchase-qty').value)||0;
    const cost=parseFloat(document.getElementById('purchase-cost').value)||0;
    if(!prodId||!qty){showToast('ادخل البيانات كلها!','error');return;}
    const prod=products.find(p=>p.id===prodId);if(!prod)return;
    prod.stock+=qty;
    const batch=writeBatch(db);
    batch.update(doc(db,'products',prodId),{stock:prod.stock});
    const pRef=doc(collection(db,'purchases'));
    const pData={prodId,prodName:prod.name,qty,cost,timestamp:serverTimestamp()};
    batch.set(pRef,pData);
    await batch.commit();
    purchases.unshift({id:pRef.id,...pData,timestamp:{toDate:()=>new Date()}});
    renderInventory();renderSalesProducts();renderFavorites();renderPurchaseLog();
    showToast(`✅ تم تسجيل ${qty} قطعة`,'success');
    document.getElementById('purchase-qty').value='';document.getElementById('purchase-cost').value='';
  },

  // Calendar
  calNav(dir){calMonth+=dir;if(calMonth>11){calMonth=0;calYear++;}if(calMonth<0){calMonth=11;calYear--;}renderCalendar();},
  calClick(y,m,d){
    const clicked=new Date(y,m,d);clicked.setHours(0,0,0,0);
    if(!rangeStart||rangeEnd){rangeStart=clicked;rangeEnd=null;}
    else if(clicked<rangeStart){rangeEnd=rangeStart;rangeStart=clicked;}
    else if(clicked.getTime()===rangeStart.getTime()){rangeEnd=null;}
    else rangeEnd=clicked;
    renderCalendar();renderReports();
  },
  setQuick(type,el){
    calMode=type;document.querySelectorAll('.cal-quick-btn').forEach(b=>b.classList.remove('active'));el.classList.add('active');
    const t=today0();
    if(type==='today'){rangeStart=new Date(t);rangeEnd=null;document.getElementById('cal-wrapper').style.display='none';}
    else if(type==='yesterday'){rangeStart=addDays(t,-1);rangeEnd=null;document.getElementById('cal-wrapper').style.display='none';}
    else if(type==='week'){rangeStart=addDays(t,-6);rangeEnd=new Date(t);document.getElementById('cal-wrapper').style.display='none';}
    else if(type==='month'){rangeStart=new Date(t.getFullYear(),t.getMonth(),1);rangeEnd=new Date(t);document.getElementById('cal-wrapper').style.display='none';}
    else{document.getElementById('cal-wrapper').style.display='block';rangeStart=null;rangeEnd=null;renderCalendar();}
    if(type!=='custom')renderReports();
  },
  setCompare(mode,el){
    compareMode=mode;
    document.querySelectorAll('#cmp-day,#cmp-week,#cmp-month').forEach(b=>b.classList.remove('active'));
    el.classList.add('active');renderCompare();
  },

  // Admin
  exportBackup(){
    const data={exportDate:new Date().toLocaleString('ar-EG'),categories,products,orders,purchases};
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;
    a.download=`SnackyWacky-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();URL.revokeObjectURL(url);
    showToast('✅ تم تنزيل النسخة الاحتياطية','success');
  },
  exportExcel(){
    const{from,to}=getDateRange();
    const filtered=orders.filter(o=>{const d=getOrderDate(o);return d>=from&&d<to;});
    if(!filtered.length){showToast('مفيش بيانات للتصدير','error');return;}
    let csv='التاريخ,الطلبات,الخصم,الإجمالي,ملاحظة\n';
    filtered.forEach(o=>{
      const d=getOrderDate(o);
      const items=o.items?.map(i=>`${i.name}(${i.qty})`).join(' - ')||'';
      csv+=`"${d.toLocaleString('ar-EG')}","${items}",${o.discountAmount||0},${o.total},"${o.note||''}"\n`;
    });
    const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;
    a.download=`SnackyWacky-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();URL.revokeObjectURL(url);
    showToast('✅ تم تصدير Excel','success');
  },
  exportPDF(){
    const{from,to}=getDateRange();
    const filtered=orders.filter(o=>{const d=getOrderDate(o);return d>=from&&d<to;});
    if(!filtered.length){showToast('مفيش بيانات للتصدير','error');return;}
    const totalSales=filtered.reduce((s,o)=>s+o.total,0);
    const totalDisc=filtered.reduce((s,o)=>s+(o.discountAmount||0),0);
    const filtPurch=purchases.filter(p=>{const d=getOrderDate(p);return d>=from&&d<to;});
    const totalCost=filtPurch.reduce((s,p)=>s+p.cost,0);
    const profit=totalSales-totalCost;
    const dateLabel=from.toLocaleDateString('ar-EG')+' — '+(to.toLocaleDateString('ar-EG'));
    const rows=filtered.map(o=>{
      const d=getOrderDate(o);
      const items=o.items?.map(i=>`${i.emoji||''}${i.name}(${i.qty})`).join(' · ')||'';
      return`<tr>
        <td>${d.toLocaleString('ar-EG')}</td>
        <td>${items}</td>
        <td>${o.discountAmount||0} ج</td>
        <td><strong>${o.total} ج</strong></td>
        <td>${o.note||'—'}</td>
      </tr>`;
    }).join('');
    const html=`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>تقرير SnackyWacky</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box;font-family:Arial,sans-serif;}
  body{padding:30px;color:#1a1a2e;background:#fff;direction:rtl;}
  .header{text-align:center;margin-bottom:24px;border-bottom:3px solid #f4a261;padding-bottom:16px;}
  .header h1{font-size:28px;color:#f4a261;margin-bottom:4px;}
  .header p{color:#8d99ae;font-size:14px;}
  .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px;}
  .stat{background:#f8f9fa;border-radius:10px;padding:14px;text-align:center;border-top:3px solid #f4a261;}
  .stat-val{font-size:22px;font-weight:900;color:#1a1a2e;}
  .stat-lbl{font-size:12px;color:#8d99ae;margin-top:4px;}
  .stat.green .stat-val{color:#2a9d8f;}
  .stat.red .stat-val{color:#e63946;}
  table{width:100%;border-collapse:collapse;font-size:13px;}
  th{background:#1a1a2e;color:white;padding:10px;text-align:right;}
  td{padding:9px 10px;border-bottom:1px solid #eee;text-align:right;}
  tr:nth-child(even){background:#f8f9fa;}
  .footer{text-align:center;margin-top:24px;font-size:12px;color:#8d99ae;}
  @media print{body{padding:10px;}}
</style>
</head>
<body>
  <div class="header">
    <h1>☕ SnackyWacky</h1>
    <p>تقرير المبيعات — ${dateLabel}</p>
  </div>
  <div class="stats">
    <div class="stat green"><div class="stat-val">${totalSales} ج</div><div class="stat-lbl">إجمالي المبيعات</div></div>
    <div class="stat"><div class="stat-val">${filtered.length}</div><div class="stat-lbl">عدد الفواتير</div></div>
    <div class="stat red"><div class="stat-val">${totalDisc} ج</div><div class="stat-lbl">إجمالي الخصومات</div></div>
    <div class="stat green"><div class="stat-val">${profit} ج</div><div class="stat-lbl">الربح الصافي</div></div>
  </div>
  <table>
    <thead><tr><th>التاريخ</th><th>الطلبات</th><th>الخصم</th><th>الإجمالي</th><th>ملاحظة</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="footer">تم إنشاء هذا التقرير بواسطة SnackyWacky — ${new Date().toLocaleString('ar-EG')}</div>
</body>
</html>`;
    const win=window.open('','_blank');
    win.document.write(html);
    win.document.close();
    setTimeout(()=>{win.print();},500);
    showToast('✅ جاري فتح التقرير للطباعة','success');
  },
  async adminClearOrders(){
    confirmWithPassword(async()=>{
    if(!confirm('هتحذف كل الفواتير؟ مش هترجع!'))return;
    const snap=await getDocs(collection(db,'orders'));
    const batch=writeBatch(db);snap.docs.forEach(d=>batch.delete(d.ref));
    await batch.commit();orders=[];shiftOrders=[];renderReports();renderAdminStats();renderSummaries();showToast('تم حذف الفواتير','success');
    });},
  async adminResetStock(){
    confirmWithPassword(async()=>{
    if(!confirm('هترجع المخزون لأصفار؟'))return;
    const batch=writeBatch(db);
    products.forEach(p=>{const cat=categories.find(c=>c.id===p.catId);if(cat?.hasStock){p.stock=0;batch.update(doc(db,'products',p.id),{stock:0});}});
    await batch.commit();renderInventory();renderSalesProducts();showToast('تم إعادة ضبط المخزون','success');
    });},
  async adminFullReset(){
    confirmWithPassword(async()=>{
    if(!confirm('تحذير! هتمسح كل حاجة. متأكد تماماً؟'))return;
    if(!confirm('تأكيد تاني — مش هترجع!'))return;
    const[cS,pS,oS,puS]=await Promise.all([getDocs(collection(db,'categories')),getDocs(collection(db,'products')),getDocs(collection(db,'orders')),getDocs(collection(db,'purchases'))]);
    const batch=writeBatch(db);
    cS.docs.forEach(d=>batch.delete(d.ref));pS.docs.forEach(d=>batch.delete(d.ref));oS.docs.forEach(d=>batch.delete(d.ref));puS.docs.forEach(d=>batch.delete(d.ref));
    await batch.commit();categories=[];products=[];orders=[];purchases=[];shiftOrders=[];
    await seedDefaults();
    updateShiftBadge();renderSalesCats();renderSalesProducts();renderFavorites();renderInvCats();renderInventory();renderReports();renderAdminStats();renderSummaries();
    showToast('✅ تم التصفير الكامل','success');
    });},

  // Navigation
  switchScreen(name,el){
    document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(n=>n.classList.remove('active'));
    document.getElementById('screen-'+name).classList.add('active');
    el.classList.add('active');
    document.getElementById('search-bar').style.display=name==='sales'?'block':'none';
    if(name==='reports')renderReports();
    if(name==='admin'){renderAdminStats();applyTheme(currentTheme);}
  },
  closeModal(id){document.getElementById(id).classList.remove('open');},
};

// ===== CATS LIST (internal) =====
function renderCatsList(){
  const el=document.getElementById('cats-list');
  if(!categories.length){el.innerHTML='<div class="empty-state"><p>مفيش كاتيجوريز</p></div>';return;}
  el.innerHTML=categories.map(c=>`
    <div class="cat-row">
      <div>
        <div class="cat-row-name"><span class="cat-color-dot" style="background:${c.color||'#f4a261'};"></span>${c.name}</div>
        <div class="cat-row-type">${c.hasStock?'📦 فيها مخزون':'🍽️ بلا مخزون'}</div>
      </div>
      <button class="btn-icon btn-icon-red" onclick="SW.deleteCat('${c.id}')">🗑️</button>
    </div>`).join('');
}

function renderPurchaseLog(){
  const el=document.getElementById('purchase-log');
  if(!purchases.length){el.innerHTML='<div class="empty-state"><p>مفيش مشتريات</p></div>';return;}
  el.innerHTML=purchases.slice(0,8).map(p=>{
    const d=p.timestamp?.toDate?p.timestamp.toDate():new Date((p.timestamp?.seconds||0)*1000);
    return`<div class="purchase-item">
      <div><strong>${p.prodName}</strong><br><span style="font-size:11px;color:var(--text2);">${p.qty} قطعة · ${fmtDate(d)}</span></div>
      <div class="purchase-item-cost">${p.cost} ج</div>
    </div>`;
  }).join('');
}

// ===== TOAST =====
function confirmWithPassword(action){
  const pass=prompt('🔐 ادخل الباسورد للتأكيد:');
  if(pass===null)return;
  if(pass===appPassword){action();}
  else{showToast('❌ باسورد غلط!','error');}
}

function updateShiftBadge(){
  const badge=document.getElementById('shift-badge');
  if(!badge)return;
  if(shiftActive){
    badge.textContent='⏱️ شيفت شغال';
    badge.style.background='var(--green)';badge.style.color='white';
  }else{
    badge.textContent='▶️ ابدأ شيفت';
    badge.style.background='rgba(181,164,255,0.2)';badge.style.color='var(--purple)';
  }
}

function showToast(msg,type=''){
  const t=document.getElementById('toast');
  t.textContent=msg;t.className='toast show '+type;
  setTimeout(()=>t.classList.remove('show'),2500);
}

// ===== ONLINE/OFFLINE =====
window.addEventListener('offline',()=>{
  document.getElementById('offline-bar').classList.add('show');
  document.getElementById('conn-badge').textContent='بدون نت';
  document.getElementById('conn-badge').className='badge badge-red';
});
window.addEventListener('online',()=>{
  document.getElementById('offline-bar').classList.remove('show');
  document.getElementById('conn-badge').textContent='متصل';
  document.getElementById('conn-badge').className='badge badge-green';
});

// ===== MODAL CLOSE ON BACKDROP =====
document.querySelectorAll('.modal-overlay').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)m.classList.remove('open');}));

// ===== NOTIFICATIONS PERMISSION =====
if(typeof Notification!=='undefined'&&Notification.permission==='default'){
  try{Notification.requestPermission();}catch(e){}
}

// ===== EXPOSE SW =====
window.SW=SW;

// ===== INIT =====
async function init(){
  try{
    applyTheme(currentTheme);
    const t=today0();rangeStart=new Date(t);
    await loadAll();
    updateShiftBadge();renderSalesCats();renderSalesProducts();renderFavorites();
    renderInvCats();renderInventory();
    renderReports();renderSummaries();
    document.getElementById('loader').style.display='none';
  }catch(e){
    document.getElementById('loader').innerHTML=`
      <div style="font-size:48px;">⚠️</div>
      <p style="color:#e63946;text-align:center;padding:20px;">
        خطأ في الاتصال<br>
        <small style="color:#8d99ae;">${e.message}</small>
      </p>`;
  }
}
init();

// Made-up numbers for three pretend schools: one workbook with a tab for each school's actuals and budget, and a transaction list.
// Nothing here comes from a real company. Every vendor is invented.
(function(){
  const M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const season=[1,1.01,1.02,1.02,1.01,.93,.9,.97,1.04,1.05,1.05,1.03];
  const A=[['Income',null],['Tuition',118000,1],['State subsidy',41000,1],['Food program',5200,1],['Registration fees',2100,0],['Expenses',null],
    ['Payroll',null],['Teacher wages',88000,.6,'Payroll'],['Admin salaries',12500,0,'Payroll'],['Payroll taxes',7900,.6,'Payroll'],['Benefits',5400,0,'Payroll'],['Rent',17500,0],['Food',6900,1],['Classroom supplies',2600,.8],['Utilities',2450,0],['Insurance',2200,0],['Marketing',1900,0],['Repairs',1500,0],['Travel and meals',420,0],['Software and phones',980,0],['Loan interest',1450,0],['Depreciation',2200,0]];
  let s=7;const r=()=>(s=s*16807%2147483647)/2147483647;
  const S=[['Maple School',1,{}],['Cedar School',.8,{'Teacher wages':1.13,Tuition:.97}],['Juniper School',1.15,{Marketing:1.6,Tuition:1.04,Food:1.04,'Admin salaries':1.3}],['Palm School',.95,{Tuition:.955,Food:.95}],['Cypress School',1.05,{}],['Magnolia School',.9,{}]];
  const CITY={Maple:'Tucson',Cedar:'Tucson',Juniper:'Tucson',Palm:'Tampa',Cypress:'Tampa',Magnolia:'Tampa'},STEP=[['Cypress School','Insurance',8,1.62],['Magnolia School','Teacher wages',7,.94]]; // a new level that starts partway through the year
  // what happened this fall: [school, account, month, change, vendor, day, memo]
  const E=[['Cypress School','Marketing',10,2400,'Sunny Billboards',6,'Open house billboard'],['Cedar School','Repairs',10,4180,'Cactus Plumbing',12,'Water heater replacement'],
    ['Maple School','Travel and meals',10,1640,'Lakeside Hotel',9,'Directors conference, 2 rooms'],['Maple School','Travel and meals',10,1120,'Skyline Air',3,'Flights to directors conference'],['Maple School','Travel and meals',10,880,'Early Learning Summit',2,'Conference registration'],
    ['Maple School','Repairs',8,3700,'Summit Roofing',18,'Roof patch'],['Cedar School','Repairs',8,2950,'Summit Roofing',21,'Gutter repair'],['Juniper School','Repairs',8,4200,'Summit Roofing',24,'Roof patch']];
  const MOVED=[['Juniper School','Desert Power','Utilities',9,'Utilities',10,2,'October service'],['Maple School','Bright Kids Supply','Classroom supplies',10,'Food',10,14,'Art tables and paint']];
  const V={Food:[['Harvest Foods',.42,6],['Harvest Foods',.42,20],['Sunrise Dairy',.16,11]],'Classroom supplies':[['Bright Kids Supply',.86,14],['Paper Trail',.14,20]],Utilities:[['Desert Power',.72,28],['City Water',.28,17]],Marketing:[['Lantern Ads',1,5]],Repairs:[['Handy Crew',.7,10],['Green Yard Care',.3,25]],'Travel and meals':[['Mileage paid back',1,27]],'Software and phones':[['Cloudbook',.55,1],['Hello Phones',.45,15]]};
  const book=[],tx={};
  S.forEach(([n,k,off])=>['Actual','Budget'].forEach(kind=>{
    const act=kind==='Actual',N=act?11:12,rows=[[{v:n}],[{v:act?'Profit and Loss':'Budget'}],[{v:'January - '+(act?'November':'December')+', 2026'}],[],[{v:''},...M.slice(0,N).map(m=>({v:m+' 2026'})),{v:'Total'}]];
    A.forEach(([a,base,sea,par])=>{if(base==null)return rows.push([{v:(a==='Payroll'?'   ':'')+a}]);
      const late=act&&a==='Teacher wages'&&k===.8,flat=act&&E.some(e=>e[0]===n&&e[1]===a);
      const v=M.slice(0,N).map((_,i)=>{let x=base*k*(1+(season[i]-1)*sea);if(act)x*=(late?(i<6?1.03:off[a]):(off[a]||1))*(1+(r()-.5)*(flat?.03:.05));if(act)STEP.forEach(e=>{if(e[0]===n&&e[1]===a&&i>=e[2])x*=e[3]});x=Math.round(x);
        if(act&&V[a]&&i>=7){const L=tx[a]=tx[a]||[];let left=x;V[a].forEach(([w,p,d],j)=>{const amt=j===V[a].length-1?left:Math.round(x*p);left-=amt;L.push([i,d,w,'',n,amt])});E.forEach(e=>{if(e[0]===n&&e[1]===a&&e[2]===i)L.push([i,e[5],e[4],e[6],n,e[3]])})}
        if(act)E.forEach(e=>{if(e[0]===n&&e[1]===a&&e[2]===i)x+=e[3]});return x});
      rows.push([{v:(par?'      ':'   ')+a},...v.map(x=>({v:x})),{v:v.reduce((p,q)=>p+q,0)}])});
    // two bills that landed in the wrong place: one a month late, one in the wrong account
    if(act)MOVED.forEach(([sc,w,a0,i0,a1,i1,d,m])=>{if(sc!==n)return;const j=tx[a0].findIndex(t=>t[4]===n&&t[2]===w&&t[0]===i0),b=tx[a0].splice(j,1)[0],row=a=>rows.find(q=>String(q[0]&&q[0].v).trim()===a);row(a0)[i0+1].v-=b[5];row(a0)[N+1].v-=b[5];row(a1)[i1+1].v+=b[5];row(a1)[N+1].v+=b[5];tx[a1].push([i1,d,w,m,n,b[5]])});
    const net=M.slice(0,N).map((_,i)=>{let t=0,inc=true;rows.slice(5).forEach(q=>{const l=String(q[0].v).trim();if(l==='Expenses')inc=false;const x=q[i+1]&&q[i+1].v;if(typeof x==='number')t+=inc?x:-x});return t});
    rows.push([{v:'Net Income'},...net.map(v=>({v})),{v:net.reduce((p,q)=>p+q,0)}]);
    book.push({name:'Schools 2026.xlsx',sheet:CITY[n.replace(' School','')]+' - '+n.replace(' School','')+' '+kind,rows})}));
  const t=[[{v:'Transaction Detail by Account'}],[{v:'August through November 2026'}],[],['','Type','Date','Num','Name','Memo','Class','Amount'].map(v=>({v}))];let num=2041;
  Object.keys(tx).forEach(a=>{t.push([{v:a}]);let sum=0;tx[a].sort((p,q)=>p[0]-q[0]||p[1]-q[1]).forEach(([i,d,w,m,c,amt])=>{sum+=amt;t.push([{v:''},{v:'Bill'},{v:`${i+1}/${d}/2026`},{v:String(num++)},{v:w},{v:m},{v:c},{v:amt}])});t.push([{v:'Total '+a},{v:''},{v:''},{v:''},{v:''},{v:''},{v:''},{v:sum}])});
  window.SAMPLE=book;window.SAMPLE_TX={name:'Transactions 2026.xlsx',sheet:'Sheet1',rows:t};
})();
window.SAMPLE_KIDS={};

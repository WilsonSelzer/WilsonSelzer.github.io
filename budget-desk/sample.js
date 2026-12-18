// Made-up numbers for three pretend schools. Nothing here comes from a real company.
window.SAMPLE=(function(){
  const M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const season=[1,1.01,1.02,1.02,1.01,.93,.9,.97,1.04,1.05,1.05,1.03];
  const A=[['Income',null],['Tuition',118000,1],['State subsidy',41000,1],['Food program',5200,1],['Registration fees',2100,0],['Expenses',null],
    ['Payroll',null],['Teacher wages',88000,.6,'Payroll'],['Admin salaries',12500,0,'Payroll'],['Payroll taxes',7900,.6,'Payroll'],['Benefits',5400,0,'Payroll'],['Rent',17500,0],['Food',6900,1],['Classroom supplies',2600,.8],['Utilities',2450,0],['Insurance',2200,0],['Marketing',1900,0],['Repairs',1500,0],['Software and phones',980,0],['Loan interest',1450,0],['Depreciation',2200,0]];
  let s=7;const r=()=>(s=s*16807%2147483647)/2147483647;
  const S=[['Maple School',1,{}],['Cedar School',.8,{'Teacher wages':1.13,Tuition:.97}],['Juniper School',1.15,{Marketing:1.6,Tuition:1.04,Food:1.12,'Admin salaries':1.3}]];
  const out=[];
  S.forEach(([n,k,off])=>['actual','budget'].forEach(kind=>{
    const N=kind==='actual'?11:12,rows=[[{v:n}],[{v:kind==='actual'?'Profit and Loss':'Budget Overview'}],[{v:'January - '+(N===11?'November':'December')+', 2026'}],[],[{v:''},...M.slice(0,N).map(m=>({v:m+' 2026'})),{v:'Total'}]];
    A.forEach(([a,base,sea,par])=>{if(base==null)return rows.push([{v:(a==='Payroll'?'   ':'')+a}]);
      const late=kind==='actual'&&a==='Teacher wages'&&k===.8;
      const v=M.slice(0,N).map((_,i)=>{let x=base*k*(1+(season[i]-1)*sea);if(kind==='actual')x*=(late?(i<6?1.03:off[a]):(off[a]||1))*(1+(r()-.5)*.05);if(kind==='actual'&&a==='Repairs'&&i===8)x*=3.4;return Math.round(x)});
      rows.push([{v:(par?'      ':'   ')+a},...v.map(x=>({v:x})),{v:v.reduce((p,q)=>p+q,0)}])});
    const net=M.slice(0,N).map((_,i)=>{let t=0,inc=true;rows.slice(5).forEach(q=>{const l=String(q[0].v).trim();if(l==='Expenses')inc=false;const x=q[i+1]&&q[i+1].v;if(typeof x==='number')t+=inc?x:-x});return t});
    rows.push([{v:'Net Income'},...net.map(v=>({v}))]);
    out.push({name:n+(kind==='actual'?' P&L 2026.xlsx':' Budget 2026.xlsx'),rows})}));
  return out})();
window.SAMPLE_KIDS={'Maple School':[96,110],'Cedar School':[74,90],'Juniper School':[112,120]};

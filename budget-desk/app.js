(function(){
'use strict';
const C=window.Core,$=s=>document.querySelector(s),esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const FULL=['January','February','March','April','May','June','July','August','September','October','November','December'];
const usd=n=>{n=Math.round(n);if(Object.is(n,-0))n=0;return(n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-US')},sg=n=>{n=Math.round(n);return(n<0?'−':n>0?'+':'')+'$'+Math.abs(n).toLocaleString('en-US')},pc=p=>p==null?'':(p<0?'−':'+')+Math.abs(p*100).toFixed(1)+'%';
let files=[],demo=false;
const st={tab:'var',ent:'*',year:null,through:null,span:'m',usd:1000,pct:5,only:false,method:'avg3',growth:{income:0,cost:0},adj:{},next:{income:3,payroll:4,other:3},nextAdj:{}};

async function readFile(f){
  const ext=(f.name.match(/\.([a-z0-9]+)$/i)||[])[1];
  if(/^csv$/i.test(ext))return C.parseGrid(C.parseCSV(await f.text()),f.name,'');
  if(/^xls$/i.test(ext))throw Error('This is the older .xls format. Open it in Excel and save it as .xlsx.');
  if(!/^xlsx$/i.test(ext))throw Error('I can read .xlsx and .csv files.');
  const wb=new ExcelJS.Workbook();try{await wb.xlsx.load(await f.arrayBuffer())}catch(e){throw Error("I couldn't open this file. If it has a password, remove it and try again.")}
  let last;for(const ws of wb.worksheets){const rows=[];ws.eachRow({includeEmpty:true},(row,r)=>{const a=[];row.eachCell({includeEmpty:true},(c,k)=>{let v=c.value,o={v:null};if(v&&typeof v==='object'&&!(v instanceof Date)){if(v.formula!=null||v.sharedFormula!=null)o={f:c.formula,v:v.result};else if(v.richText)o={v:v.richText.map(x=>x.text).join('')};else if('text' in v)o={v:String(v.text)};else if('result' in v)o={v:v.result}}else o={v};a[k-1]=o});rows[r-1]=a});
    try{return C.parseGrid(rows,f.name,ws.name)}catch(e){last=e}}
  throw last||Error('This file is empty.');
}
async function add(list){
  const errs=[];if(demo){files=[];demo=false}for(const f of list){try{const p=await readFile(f);const i=files.findIndex(x=>x.file===p.file);i>=0?files[i]=p:files.push(p)}catch(e){errs.push([f.name,e.message])}}
  $('#errs').innerHTML=errs.map(([n,m])=>`<div class="err" style="margin:14px 22px 0"><b>${esc(n)}:</b> ${esc(m)}</div>`).join('');start();
}
function start(){const on=files.length>0;$('#empty').hidden=on;$('#app').hidden=!on;$('#demoTag').hidden=!demo;['#add','#xl','#reset'].forEach(s=>$(s).hidden=!on);if(on){st.year=null;st.through=null;draw()}}
const ents=()=>[...new Set(files.map(f=>f.entity))];
function sets(ent){const p=files.filter(f=>ent==='*'||f.entity===ent);return{a:C.combine(p.filter(f=>f.kind==='actual')),b:C.combine(p.filter(f=>f.kind==='budget'))}}
function lastFull(a,y){let t=-1;for(let i=0;i<12;i++){const k=y*12+i;if(!a.partial.includes(k)&&a.lines.some(l=>l.months[k]))t=i}return t}
const opt=()=>({year:st.year,through:st.through,method:st.method,growth:st.growth,adj:st.adj,next:st.next,nextAdj:st.nextAdj});
const profit=(ls,f)=>C.sum(ls,l=>l.sign*f(l));
const rng=(v,i,j)=>{let t=0;for(let x=i;x<=j;x++)t+=v[x];return t};
const field=(id,l,v,u,w)=>`<div class="f"><label for="${id}">${l}</label><div class="u">${u==='$'?'$':''}<input id="${id}" type="number" step="any" value="${v}"${w?` style="width:${w}px"`:''}>${u==='%'?'%':''}</div></div>`;

function draw(){
  const all=sets('*'),list=ents();if(st.ent!=='*'&&!list.includes(st.ent))st.ent='*';
  const s=sets(st.ent),years=[...new Set([...all.a.months,...all.b.months].map(k=>Math.floor(k/12)))].sort();
  if(!years.includes(st.year)){const ay=[...new Set(all.a.months.map(k=>Math.floor(k/12)))].filter(y=>lastFull(all.a,y)>=0);st.year=ay.length?Math.max(...ay):years[years.length-1];st.through=null}
  const max=lastFull(all.a,st.year);if(st.through==null||st.through>max)st.through=max;
  const m=C.model(s.a,s.b,opt()),L=m.lines,T=st.through,hasB=L.some(l=>l.bud.some(Boolean)),hasA=T>=0,hasLY=s.a.months.some(k=>Math.floor(k/12)===st.year-1);
  const tabs=[['var','Variance'],['fc','Forecast'],['nx',`${st.year+1} budget`]];if(list.length>1)tabs.splice(1,0,['sch','By school']);if(!tabs.some(t=>t[0]===st.tab))st.tab='var';
  $('#tabs').innerHTML=tabs.map(([k,n])=>`<button data-t="${k}" aria-pressed="${k===st.tab}">${n}</button>`).join('');
  $('#ent').innerHTML=(list.length>1?'<option value="*">All schools</option>':'')+list.map(e=>`<option${e===st.ent?' selected':''}>${esc(e)}</option>`).join('');
  $('#yr').innerHTML=years.map(y=>`<option${y===st.year?' selected':''}>${y}</option>`).join('');
  $('#thru').innerHTML=hasA?C.MONTHS.slice(0,max+1).map((n,i)=>`<option value="${i}"${i===T?' selected':''}>${n}</option>`).join(''):'<option>No actuals</option>';
  $('#opts').innerHTML='';$('#note').textContent='';
  ({var:drawVar,sch:drawSch,fc:drawFc,nx:drawNx})[st.tab](L,{hasA,hasB,hasLY,T});drawFiles();
  if(st.tab!=='nx'&&hasB){const no=(st.ent==='*'?list:[st.ent]).filter(e=>!files.some(f=>f.entity===e&&f.kind==='budget')),na=(st.ent==='*'?list:[st.ent]).filter(e=>!files.some(f=>f.entity===e&&f.kind==='actual'));const t=[no.length&&`No budget file for ${no.join(', ')}`,na.length&&`No actuals for ${na.join(', ')}`].filter(Boolean).join('. ');if(t)$('#say').insertAdjacentHTML('beforeend',`<span class="b" style="display:block;font-size:16px;margin-top:8px">${esc(t)}, so the totals don't compare like with like.</span>`)}
}
function body(L,cols,line,tot){ // rows grouped by section, with totals and profit at the bottom
  let h='';C.SECTIONS.forEach(sec=>{const g=L.filter(l=>l.section===sec);if(!g.length)return;const vis=g.map(line).filter(Boolean);
    h+=`<tr class="h"><td colspan="${cols}">${C.SECNAME[sec]}</td></tr>${vis.join('')}<tr class="t"><td>Total ${C.SECNAME[sec].toLowerCase()}</td>${tot(g,C.isIncome(sec)?1:-1,false)}</tr>`});
  return h+`<tr class="n"><td>Profit</td>${tot(L,1,true)}</tr>`}
const nm=l=>`${esc(l.name)}${l.path.length>1?`<br><small style="color:var(--mute)">${esc(l.path.slice(0,-1).join(' > '))}</small>`:''}`;

function drawVar(L,{hasA,hasB,T}){
  if(!hasA){$('#say').textContent='Add a Profit and Loss file to see actuals.';$('#kpi').innerHTML='';$('#tw').innerHTML='';return}
  const i0=st.span==='m'?T:0,per=st.span==='m'?FULL[T]+' '+st.year:'January to '+FULL[T]+' '+st.year,lim={usd:+st.usd||0,pct:+st.pct||0},V=l=>C.variance(l,i0,T,lim);
  const inc=L.filter(l=>l.sign>0),cost=L.filter(l=>l.sign<0),a=f=>C.sum(f,l=>rng(l.act,i0,T)),b=f=>C.sum(f,l=>rng(l.bud,i0,T)),pa=a(inc)-a(cost),pb=b(inc)-b(cost),d=pa-pb;
  if(hasB){const bad=L.map(l=>({l,v:V(l)})).filter(x=>!x.v.good).sort((p,q)=>Math.abs(q.v.d)-Math.abs(p.v.d))[0],good=L.map(l=>({l,v:V(l)})).filter(x=>x.v.good).sort((p,q)=>Math.abs(q.v.d)-Math.abs(p.v.d))[0],w=d<0?bad:good;
    $('#say').innerHTML=`${st.span==='m'?'In '+FULL[T]:'So far this year'}, profit is <span class="${d<0?'b':'g'}">${usd(Math.abs(d))} ${d<0?'below':'above'} budget</span>.${w?` The biggest ${d<0?'drag':'help'} is ${esc(w.l.name)}, ${usd(Math.abs(w.v.d))} ${w.v.d<0?'under':'over'}.`:''}`}
  else $('#say').textContent=`${st.span==='m'?'In '+FULL[T]:'So far this year'}, profit is ${usd(pa)}. Add a budget file to see variances.`;
  $('#kpi').innerHTML=[['Income',a(inc),b(inc)],['Costs',a(cost),b(cost)],['Profit',pa,pb]].map(([n,x,y])=>`<div><b>${usd(x)}</b>${n}${hasB?', budget '+usd(y):''}</div>`).join('');
  $('#opts').innerHTML=`<div class="seg" id="span"><button data-s="m" aria-pressed="${st.span==='m'}">${FULL[T]}</button><button data-s="y" aria-pressed="${st.span==='y'}">Year to date</button></div>`+(hasB?field('lu','Flag if off by at least',st.usd,'$')+field('lp','and at least',st.pct,'%')+`<label class="chk"><input type="checkbox" id="only"${st.only?' checked':''}>Only show flagged</label>`:'');
  const cells=(x,y,good,flag)=>`<td>${usd(x)}</td>`+(hasB?`<td>${usd(y)}</td><td class="${Math.abs(x-y)<.5?'':good?'g':'b'}">${sg(x-y)}</td><td class="${flag?'b':''}">${pc(y?(x-y)/Math.abs(y):null)}</td>`:'');
  $('#tw').innerHTML=`<table><thead><tr><th>${esc(per)}</th><th>Actual</th>${hasB?'<th>Budget</th><th>Difference</th><th>%</th>':''}</tr></thead><tbody>${body(L,hasB?5:2,l=>{const v=V(l);if(st.only&&!v.flag)return'';return`<tr class="${hasB&&v.flag&&!v.good?'fl':''}"><td>${nm(l)}</td>${cells(v.a,v.b,v.good,v.flag&&!v.good)}</tr>`},(g,s,net)=>{const x=net?profit(g,l=>rng(l.act,i0,T)):a(g),y=net?profit(g,l=>rng(l.bud,i0,T)):b(g);return cells(x,y,(x-y)*s>=0,false)})}</tbody></table>`;
  $('#note').textContent=hasB?'Green helps profit and rust hurts it. A cost over budget hurts, and income over budget helps.':'';
}
function drawSch(_,{T}){
  const i0=st.span==='m'?T:0,R=ents().map(e=>{const s=sets(e),L=C.model(s.a,s.b,opt()).lines,f=(q,k)=>C.sum(L.filter(q),l=>rng(l[k],i0,T)),I=l=>l.sign>0,K=l=>l.sign<0;return{e,i:f(I,'act'),c:f(K,'act'),p:f(I,'act')-f(K,'act'),bp:f(I,'bud')-f(K,'bud'),hb:L.some(l=>l.bud.some(Boolean))}}).sort((a,b)=>(a.p-a.bp)-(b.p-b.bp));
  const w=R.find(r=>r.hb),under=R.filter(r=>r.hb&&r.p<r.bp).length;$('#say').innerHTML=w?`${under} of ${R.length} schools ${under===1?'is':'are'} below budget ${st.span==='m'?'in '+FULL[T]:'so far this year'}.${w.p<w.bp?` ${esc(w.e)} is furthest behind, by <span class="b">${usd(w.bp-w.p)}</span>.`:''}`:'Add budget files to compare schools.';
  $('#kpi').innerHTML='';$('#opts').innerHTML=`<div class="seg" id="span"><button data-s="m" aria-pressed="${st.span==='m'}">${FULL[T]}</button><button data-s="y" aria-pressed="${st.span==='y'}">Year to date</button></div>`;
  $('#tw').innerHTML=`<table><thead><tr><th>School</th><th>Income</th><th>Costs</th><th>Profit</th><th>Margin</th><th>Budgeted profit</th><th>Difference</th></tr></thead><tbody>${R.map(r=>`<tr><td><button class="x" style="padding:0;color:inherit;font-weight:700" data-go="${esc(r.e)}">${esc(r.e)}</button></td><td>${usd(r.i)}</td><td>${usd(r.c)}</td><td>${usd(r.p)}</td><td>${r.i?(r.p/r.i*100).toFixed(1)+'%':''}</td><td>${r.hb?usd(r.bp):'No budget'}</td><td class="${r.p<r.bp?'b':'g'}">${r.hb?sg(r.p-r.bp):''}</td></tr>`).join('')}</tbody></table>`;
  $('#note').textContent='Furthest behind budget first. Click a school to see why.';
}
function drawFc(L,{hasB,hasLY,T}){
  if(st.method==='lastyear'&&!hasLY||st.method==='budget'&&!hasB)st.method='avg3';
  const o=profit(L,l=>l.outlook),b=profit(L,l=>l.budgetYear),left=11-T;
  $('#say').innerHTML=`${st.year} is on track for <span class="${o<0?'b':'g'}">${usd(o)} in profit</span>${hasB?`, ${usd(Math.abs(o-b))} ${o<b?'below':'above'} budget`:''}.`;
  $('#kpi').innerHTML=[['Income, full year',C.sum(L.filter(l=>l.sign>0),l=>l.outlook)],['Costs, full year',C.sum(L.filter(l=>l.sign<0),l=>l.outlook)]].map(([n,x])=>`<div><b>${usd(x)}</b>${n}</div>`).join('')+`<div><b>${left}</b>${left===1?'month':'months'} left to forecast</div>`;
  $('#opts').innerHTML=`<div class="f"><label for="meth">Base the rest of the year on</label><select id="meth"><option value="avg3"${st.method==='avg3'?' selected':''}>Average of the last 3 months</option>${hasB?`<option value="budget"${st.method==='budget'?' selected':''}>The budget</option>`:''}${hasLY?`<option value="lastyear"${st.method==='lastyear'?' selected':''}>Same months last year</option>`:''}</select></div>`+field('gi','Adjust income by',st.growth.income,'%')+field('gc','Adjust costs by',st.growth.cost,'%');
  const mc=(f)=>C.MONTHS.map((_,i)=>`<td class="${i>T?'fc':''}">${usd(f(i))}</td>`).join('');
  $('#tw').innerHTML=`<table><thead><tr><th>${st.year}</th><th>Adjust %</th><th>Full year</th>${hasB?'<th>Budget</th><th>Difference</th>':''}${C.MONTHS.map((n,i)=>`<th>${n}${i>T?' (forecast)':''}</th>`).join('')}</tr></thead><tbody>${body(L,hasB?17:15,l=>`<tr><td>${nm(l)}</td><td><input type="number" step="any" data-adj="${esc(l.key)}" value="${l.pct}" aria-label="Adjust ${esc(l.name)}"></td><td><b>${usd(l.outlook)}</b></td>${hasB?`<td>${usd(l.budgetYear)}</td><td class="${(l.outlook-l.budgetYear)*l.sign>=0?'g':'b'}">${sg(l.outlook-l.budgetYear)}</td>`:''}${mc(i=>l.fc[i])}</tr>`,(g,s,net)=>{const F=f=>net?profit(g,f):C.sum(g,f),x=F(l=>l.outlook),y=F(l=>l.budgetYear);return`<td></td><td>${usd(x)}</td>${hasB?`<td>${usd(y)}</td><td class="${(x-y)*s>=0?'g':'b'}">${sg(x-y)}</td>`:''}${mc(i=>F(l=>l.fc[i]))}`})}</tbody></table>`;
  $('#note').textContent='Shaded months are forecast. Change any line\'s percent to adjust only its forecast months.';
}
function drawNx(L){
  const o=profit(L,l=>l.outlook),n=profit(L,l=>l.nextYear),y=st.year+1;
  $('#say').innerHTML=`This starting budget has ${y} profit at <span class="${n<0?'b':'g'}">${usd(n)}</span>, ${usd(Math.abs(n-o))} ${n<o?'less':'more'} than ${st.year}'s forecast.`;
  $('#kpi').innerHTML=[['Income',l=>l.sign>0],['Costs',l=>l.sign<0]].map(([t,q])=>`<div><b>${usd(C.sum(L.filter(q),l=>l.nextYear))}</b>${t} in ${y}</div>`).join('');
  $('#opts').innerHTML=field('ni','Income goes up by',st.next.income,'%')+field('np','Payroll goes up by',st.next.payroll,'%')+field('no','Other costs go up by',st.next.other,'%');
  $('#tw').innerHTML=`<table><thead><tr><th>${y} starting budget</th><th>Change %</th><th>${st.year} forecast</th><th>${y} budget</th>${C.MONTHS.map(m=>`<th>${m}</th>`).join('')}</tr></thead><tbody>${body(L,16,l=>`<tr><td>${nm(l)}</td><td><input type="number" step="any" data-nadj="${esc(l.key)}" value="${l.npct}" aria-label="Change ${esc(l.name)}"></td><td>${usd(l.outlook)}</td><td><b>${usd(l.nextYear)}</b></td>${l.next.map(v=>`<td>${usd(v)}</td>`).join('')}</tr>`,(g,s,net)=>{const F=f=>net?profit(g,f):C.sum(g,f);return`<td></td><td>${usd(F(l=>l.outlook))}</td><td>${usd(F(l=>l.nextYear))}</td>${C.MONTHS.map((_,i)=>`<td>${usd(F(l=>l.next[i]))}</td>`).join('')}`})}</tbody></table>`;
  $('#note').textContent='Each line starts from this year\'s forecast, keeps the same month-to-month pattern, and grows by the percent you set. The starting percents are placeholders, so put in your own.';
}
function drawFiles(){
  $('#files').innerHTML='<h3>Your files</h3>'+files.map((f,i)=>`<div class="fr"><span>${esc(f.file)}</span><select data-k="${i}" aria-label="File type"><option value="actual"${f.kind==='actual'?' selected':''}>Actuals</option><option value="budget"${f.kind==='budget'?' selected':''}>Budget</option></select><input data-e="${i}" value="${esc(f.entity)}" aria-label="School name"><span class="${f.problems.length||f.check.ok===false?'no':f.check.ok?'ok':''}">${f.problems.length?`Couldn't read some numbers in: ${esc(f.problems.slice(0,3).join(', '))}`:f.check.ok===false?`Off from QuickBooks' net income by ${usd(f.check.off)} in ${C.monthLabel(f.check.month)}`:f.check.ok?"Matches QuickBooks' net income":'No net income line to check against'}${f.partial.length?`. ${f.partial.map(C.monthLabel).join(', ')} is a partial month, so it's left out`:''}</span><button class="x" data-x="${i}">Remove</button></div>`).join('');
}

async function excel(){
  const s=sets(st.ent),m=C.model(s.a,s.b,opt()),L=m.lines,T=st.through,wb=new ExcelJS.Workbook(),y=st.year,who=st.ent==='*'&&ents().length>1?'All schools':st.ent==='*'?ents()[0]:st.ent;
  const col=n=>{let t='';while(n>0){const r=(n-1)%26;t=String.fromCharCode(65+r)+t;n=(n-1-r)/26}return t},P='#,##0;(#,##0);"-"',Q='0.0%';
  const plan=[];let r=5;const tot={};C.SECTIONS.forEach(sec=>{const g=L.filter(l=>l.section===sec);if(!g.length)return;plan.push({r:r++,t:'h',n:C.SECNAME[sec]});const a=r;g.forEach(l=>plan.push({r:r++,t:'l',l,n:l.path.length>1?l.path.slice(1).map(()=>'   ').join('')+l.name:l.name}));tot[sec]=r;plan.push({r:r++,t:'t',a,b:r-2,n:'Total '+C.SECNAME[sec].toLowerCase()})});const netR=r;plan.push({r,t:'n',n:'Profit'});
  const netF=c=>C.SECTIONS.filter(k=>tot[k]).map(k=>(C.isIncome(k)?'+':'-')+c+tot[k]).join('').replace(/^\+/,'');
  function sheet(name,title,heads,first,put,sumCols,fmt){const w=wb.addWorksheet(name,{views:[{state:'frozen',xSplit:1,ySplit:4}]});w.getCell('A1').value=who;w.getCell('A1').font={bold:true,size:14};w.getCell('A2').value=title;w.getRow(4).values=['Account',...heads];w.getRow(4).font={bold:true};w.getColumn(1).width=34;for(let i=2;i<=heads.length+1;i++){w.getColumn(i).width=13;w.getCell(4,i).alignment={horizontal:'right',wrapText:true}}
    plan.forEach(p=>{const c=w.getCell(p.r,1);c.value=p.n;if(p.t!=='l')c.font={bold:true};if(p.t==='l')put(w,p.r,p.l);if(p.t==='t'||p.t==='n')sumCols.forEach(k=>{const a=col(k),x=w.getCell(p.r,k);x.value={formula:p.t==='t'?`SUM(${a}${p.a}:${a}${p.b})`:netF(a)};x.numFmt=P;x.font={bold:true};x.border={top:{style:'thin'}}})});
    plan.forEach(p=>{if(p.t!=='h')(fmt||(()=>{}))(w,p.r,p)});return w}
  const set=(w,rr,c,v,f)=>{const x=w.getCell(rr,c);x.value=v;x.numFmt=f||P;return x},F=(formula)=>({formula}),mcol=i=>col(i+2),ms=C.MONTHS.map(n=>n+' '+y),seq=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
  const data=(name,title,k)=>sheet(name,title,[...ms,'Total'],2,(w,rr,l)=>{l[k].forEach((v,i)=>set(w,rr,i+2,Math.round(v*100)/100));set(w,rr,14,F(`SUM(B${rr}:M${rr})`))},seq(2,14));
  const pctF=(a,b)=>F(`IF(${b}=0,"",${a}/ABS(${b}))`);
  sheet('Variance',`Actual vs. budget, ${T>=0?C.MONTHS[T]:''} ${y}`,[`${C.MONTHS[T]} actual`,`${C.MONTHS[T]} budget`,'Difference','%','Year to date actual','Year to date budget','Difference','%','Effect on profit'],2,(w,rr,l)=>{const c=mcol(T);set(w,rr,2,F(`Actuals!${c}${rr}`));set(w,rr,3,F(`Budget!${c}${rr}`));set(w,rr,6,F(`SUM(Actuals!B${rr}:${c}${rr})`));set(w,rr,7,F(`SUM(Budget!B${rr}:${c}${rr})`));set(w,rr,10,F(`IF(ABS(H${rr})<1,"",IF(H${rr}${l.sign>0?'>':'<'}0,"Helps","Hurts"))`))},[2,3,6,7],(w,rr,p)=>{set(w,rr,4,F(`B${rr}-C${rr}`));set(w,rr,5,pctF('D'+rr,'C'+rr),Q);set(w,rr,8,F(`F${rr}-G${rr}`));set(w,rr,9,pctF('H'+rr,'G'+rr),Q);if(p.t!=='l')[4,5,8,9].forEach(k=>w.getCell(rr,k).font={bold:true})});
  const lyOn=st.method==='lastyear';
  sheet('Forecast',`${y} forecast. ${T+1} months of actuals, then ${st.method==='avg3'?'the average of the last 3 months':lyOn?'the same months last year':'the budget'}. Change the yellow percents.`,['Adjust %',...ms,'Full year','Budget','Difference'],2,(w,rr,l)=>{const x=set(w,rr,2,l.pct/100,Q);x.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFF2CC'}};for(let i=0;i<12;i++){const from=mcol(Math.max(0,T-2)),to=mcol(T);const q=set(w,rr,i+3,F(i<=T?`Actuals!${mcol(i)}${rr}`:`${st.method==='avg3'?(T<0?'0':`AVERAGE(Actuals!${from}${rr}:${to}${rr})`):`'${lyOn?'Last year':'Budget'}'!${mcol(i)}${rr}`}*(1+$B${rr})`));if(i>T)q.font={color:{argb:'FF7A5A14'}}}set(w,rr,15,F(`SUM(C${rr}:N${rr})`));set(w,rr,16,F(`Budget!N${rr}`))},seq(3,16),(w,rr,p)=>{set(w,rr,17,F(`O${rr}-P${rr}`));if(p.t!=='l')w.getCell(rr,17).font={bold:true}});
  sheet(`${y+1} budget`,`${y+1} starting budget, built from the ${y} forecast. Change the yellow percents.`,['Change %',...C.MONTHS.map(n=>n+' '+(y+1)),'Total'],2,(w,rr,l)=>{const x=set(w,rr,2,l.npct/100,Q);x.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFF2CC'}};for(let i=0;i<12;i++)set(w,rr,i+3,F(`Forecast!${col(i+3)}${rr}*(1+$B${rr})`));set(w,rr,15,F(`SUM(C${rr}:N${rr})`))},seq(3,15));
  data('Actuals',`Actuals from QuickBooks, ${y}`,'act');data('Budget',`Budget, ${y}`,'bud');
  if(lyOn){const ly=new Map(s.a.lines.map(l=>[l.key,l.months]));L.forEach(l=>l.ly=C.MONTHS.map((_,i)=>(ly.get(l.key)||{})[(y-1)*12+i]||0));data('Last year',`Actuals from QuickBooks, ${y-1}`,'ly')}
  wb.calcProperties.fullCalcOnLoad=true;
  const u=URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=u;a.download=`${who.replace(/[^\w ]+/g,'')} budget desk ${C.MONTHS[Math.max(T,0)]} ${y}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(u),4000);
}

const pickEl=$('#pick');['#choose','#add'].forEach(s=>$(s).onclick=()=>pickEl.click());pickEl.onchange=()=>{add([...pickEl.files]);pickEl.value=''};
$('#demo').onclick=()=>{demo=true;files=window.SAMPLE.map(x=>C.parseGrid(x.rows,x.name,''));start()};
$('#reset').onclick=()=>{files=[];demo=false;st.adj={};st.nextAdj={};st.ent='*';st.tab='var';$('#errs').innerHTML='';start()};
$('#xl').onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{await excel()}catch(x){$('#errs').innerHTML=`<div class="err" style="margin:14px 22px 0"><b>The Excel file didn't build.</b> ${esc(x.message)}</div>`}b.disabled=false};
let depth=0;addEventListener('dragenter',e=>{e.preventDefault();depth++;document.body.classList.add('over')});addEventListener('dragover',e=>e.preventDefault());addEventListener('dragleave',()=>{if(--depth<=0){depth=0;document.body.classList.remove('over')}});addEventListener('drop',e=>{e.preventDefault();depth=0;document.body.classList.remove('over');if(e.dataTransfer.files.length)add([...e.dataTransfer.files])});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.t){st.tab=d.t;draw()}else if(d.s){st.span=d.s;draw()}else if(d.go!=null){st.ent=d.go;st.tab='var';draw()}else if(d.x!=null){files.splice(+d.x,1);start()}});
document.addEventListener('change',e=>{const t=e.target,v=+t.value||0,d=t.dataset;
  const m={ent:()=>st.ent=t.value,yr:()=>{st.year=+t.value;st.through=null},thru:()=>st.through=+t.value,lu:()=>st.usd=v,lp:()=>st.pct=v,only:()=>st.only=t.checked,meth:()=>st.method=t.value,gi:()=>st.growth.income=v,gc:()=>st.growth.cost=v,ni:()=>st.next.income=v,np:()=>st.next.payroll=v,no:()=>st.next.other=v}[t.id];
  if(m)m();else if(d.adj!=null)st.adj[d.adj]=v;else if(d.nadj!=null)st.nextAdj[d.nadj]=v;else if(d.k!=null)files[+d.k].kind=t.value;else if(d.e!=null)files[+d.e].entity=t.value.trim()||'Company';else return;
  const x=$('#tw').scrollLeft,y=$('#tw').scrollTop;draw();$('#tw').scrollLeft=x;$('#tw').scrollTop=y});
})();

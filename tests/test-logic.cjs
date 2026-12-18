const assert=require('node:assert/strict'),L=require('../src/logic.js'),E=require('../src/engine.js'),levels=require('../src/levels.json');
let states=0,moves=0;const kinds=new Set(),grades=new Set();
for(const p of levels){
  const answer=new Set(p.solution.map((c,r)=>r*p.n+c));grades.add(L.grade(p).id);
  for(let mask=0;mask<(1<<p.n);mask++){
    const cats=[...answer].filter((_,r)=>mask&(1<<r)),marks=p.regions.flatMap((_,i)=>!answer.has(i)&&(i+mask)%5===0?[i]:[]),before=JSON.stringify([cats,marks]);
    for(const move of L.deductions(p,cats,marks).moves){
      kinds.add(move.kind);if(move.cat!==null)assert.ok(answer.has(move.cat)&&!cats.includes(move.cat),p.id+' wrong placement');
      for(const i of move.targets)assert.ok(!answer.has(i),p.id+' unsound elimination '+i+' '+move.kind);moves++;
    }
    assert.equal(JSON.stringify([cats,marks]),before);states++;
  }
  const cats=[p.solution[0]],bad=p.n+p.solution[1],marks=[bad];
  const analysis=L.analyze(p,{cats,marks,recent:{cells:[bad]}});assert.equal(analysis.moves[0].kind,'repair');assert.ok(analysis.moves[0].targets.includes(bad));
  const revealed=L.reveal(p,{cats,marks},analysis);assert.equal(revealed.cat,bad,'reveal prioritizes a necessary crossed-out position');
  const guarded={n:p.n,regions:p.regions,get solution(){throw Error('saved solution must not be read');}};
  const normal=L.analyze(guarded,{cats,marks:[]});assert.ok(normal.moves.length);assert.ok(L.reveal(guarded,{cats,marks:[]},normal));assert.ok(L.grade(guarded));
}
assert.deepEqual([...grades].sort(),['advanced','basic','cross']);assert.ok(kinds.has('single'));assert.ok(kinds.has('locked'));assert.ok(kinds.has('pair'));assert.ok(kinds.has('common-exclusion'));
const p=levels[0],first=p.solution[0];assert.match(L.explainPlacement(p,[first],(first+1)%p.n),/同一行/);assert.match(L.explainPlacement(p,[first],p.n+first),/同一列/);
console.log('PASS logic: '+states+' visible cat/note states; '+moves+' sound deduction moves; repair of wrong notes; unique verified reveals; no saved-answer access; all three technique grades.');

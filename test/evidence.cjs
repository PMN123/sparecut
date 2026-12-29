'use strict';
// Recreate the numerical worked example without a DOM or remote service.
const s = require('../solver.js');
const [gift,library] = require('../examples.js');
const alt=s.plan(gift).alternative;
const damaged=structuredClone(alt.job);
damaged.scraps[0].blocked.push(215);
const runs=[gift,alt.job,damaged,library].map((job,i)=>{
  const plan=s.solve(job);
  s.verify(job,plan);
  return {scenario:['fixed','one tag may turn','extra damage at x=17 y=11','two scraps'][i],
    job,status:plan.status,needed:s.demand(job),usable:s.stock(job),
    pieces:s.needs(job),piecesFromScraps:plan.placements.filter(c=>c.board<job.scraps.length).length,
    newSheets:plan.fresh,placementChecks:plan.probes,attempts:plan.attempts,
    turned:plan.placements.filter(c=>c.rotated).map(s.tag),
    layout:plan.placements.map(p=>({id:s.tag(p),...p}))};
});
process.stdout.write(JSON.stringify(runs,null,2)+'\n');

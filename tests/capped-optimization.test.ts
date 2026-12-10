import {it,expect} from 'vitest';
import {minimumVarianceWeights} from '../src/math/portfolioOptimization';
it('allocates 60/40 when the unconstrained low-risk weight exceeds 60%',()=>{
  const weights=minimumVarianceWeights([[1,0],[0,9]],undefined,.6)?.weights;
  expect(weights?.[0]).toBeCloseTo(.6,10);
  expect(weights?.[1]).toBeCloseTo(.4,10);
  expect(minimumVarianceWeights([[1,0],[0,9]],undefined,.4)).toBeNull();
});

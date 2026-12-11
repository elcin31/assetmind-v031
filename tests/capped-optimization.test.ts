import {it,expect} from 'vitest';
import {minimumVarianceWeights} from '../src/math/portfolioOptimization';
it('allocates 60/40 when the unconstrained low-risk weight exceeds 60%',()=>{
  const weights=minimumVarianceWeights([[1,0],[0,9]],undefined,.6)?.weights;
  expect(weights?.[0]).toBeCloseTo(.6,10);
  expect(weights?.[1]).toBeCloseTo(.4,10);
  expect(minimumVarianceWeights([[1,0],[0,9]],undefined,.4)).toBeNull();
});

it('respects distinct symbol limits, including exclusion and infeasible inputs', () => {
  const matrix = [[1,0,0],[0,9,0],[0,0,4]];
  const solved = minimumVarianceWeights(matrix, undefined, [.15,1,0]);
  expect(solved?.weights[0]).toBeCloseTo(.15,10);
  expect(solved?.weights[1]).toBeCloseTo(.85,10);
  expect(solved?.weights[2]).toBe(0);
  expect(minimumVarianceWeights(matrix, undefined, [.3,.3,.3])).toBeNull();
  expect(minimumVarianceWeights(matrix, undefined, [1,1])).toBeNull();
});

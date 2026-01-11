/**
 * 预测算法属性测试
 * Property 6: 预测算法正确性
 * Property 7: 节假日预测处理
 * Validates: Requirements 7.2, 7.3, 7.4, 7.5, 7.6
 */

const fc = require('fast-check');

// 模拟预测算法核心逻辑
function calculateWeightedPrediction(values) {
  if (values.length === 0) {
    return { predicted: 0, confidence: 0, historicalData: [] };
  }

  // 权重：最近的数据权重更高
  const weights = values.map((_, i) => Math.pow(0.7, i));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  
  // 加权平均
  let weightedSum = 0;
  values.forEach((v, i) => {
    weightedSum += v * weights[i];
  });
  const predicted = Math.round(weightedSum / totalWeight);

  // 计算标准差和置信度
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);
  
  // 置信度：基于变异系数（CV）计算
  const cv = mean > 0 ? stdDev / mean : 1;
  const confidence = Math.max(0, Math.min(1, 1 - cv));

  return {
    predicted,
    confidence: Math.round(confidence * 100) / 100,
    historicalData: values,
    stdDev: Math.round(stdDev * 10) / 10,
    range: {
      min: Math.max(0, Math.round(predicted - 1.5 * stdDev)),
      max: Math.round(predicted + 1.5 * stdDev)
    }
  };
}

// 评估数据质量
function evaluateDataQuality(validDatesCount, isHoliday) {
  let dataQuality = 'sufficient';
  if (validDatesCount === 0) {
    dataQuality = 'insufficient';
  } else if (validDatesCount < 2) {
    dataQuality = 'limited';
  }

  if (isHoliday && dataQuality !== 'insufficient') {
    dataQuality = 'holiday_limited';
  }

  return dataQuality;
}

describe('预测算法 - Property 6: 预测算法正确性', () => {

  /**
   * Property 6.1: 预测值应为历史数据的加权平均值
   */
  test('Property 6.1: 预测值应为历史数据的加权平均值', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 200 }), { minLength: 1, maxLength: 4 }),
        (values) => {
          const result = calculateWeightedPrediction(values);
          
          // 手动计算加权平均
          const weights = values.map((_, i) => Math.pow(0.7, i));
          const totalWeight = weights.reduce((a, b) => a + b, 0);
          let weightedSum = 0;
          values.forEach((v, i) => {
            weightedSum += v * weights[i];
          });
          const expected = Math.round(weightedSum / totalWeight);

          expect(result.predicted).toBe(expected);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 6.2: 置信度应在0-1之间
   */
  test('Property 6.2: 置信度应在0-1之间', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 200 }), { minLength: 1, maxLength: 4 }),
        (values) => {
          const result = calculateWeightedPrediction(values);
          
          expect(result.confidence).toBeGreaterThanOrEqual(0);
          expect(result.confidence).toBeLessThanOrEqual(1);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 6.3: 数据越稳定，置信度越高
   */
  test('Property 6.3: 数据越稳定，置信度越高', () => {
    // 完全相同的数据应该有最高置信度
    const stableValues = [50, 50, 50, 50];
    const stableResult = calculateWeightedPrediction(stableValues);
    
    // 波动较大的数据应该有较低置信度
    const unstableValues = [10, 90, 20, 80];
    const unstableResult = calculateWeightedPrediction(unstableValues);

    expect(stableResult.confidence).toBeGreaterThan(unstableResult.confidence);
  });

  /**
   * Property 6.4: 预测范围应包含预测值
   */
  test('Property 6.4: 预测范围应包含预测值', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 200 }), { minLength: 1, maxLength: 4 }),
        (values) => {
          const result = calculateWeightedPrediction(values);
          
          if (result.range) {
            expect(result.predicted).toBeGreaterThanOrEqual(result.range.min);
            expect(result.predicted).toBeLessThanOrEqual(result.range.max);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 6.5: 空数据应返回零预测
   */
  test('Property 6.5: 空数据应返回零预测', () => {
    const result = calculateWeightedPrediction([]);
    
    expect(result.predicted).toBe(0);
    expect(result.confidence).toBe(0);
    expect(result.historicalData).toEqual([]);
  });

  /**
   * Property 6.6: 历史数据应被保留在结果中
   */
  test('Property 6.6: 历史数据应被保留在结果中', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 200 }), { minLength: 1, maxLength: 4 }),
        (values) => {
          const result = calculateWeightedPrediction(values);
          
          expect(result.historicalData).toEqual(values);
        }
      ),
      { numRuns: 50 }
    );
  });
});

describe('预测算法 - Property 7: 数据质量评估', () => {

  /**
   * Property 7.1: 无数据应标记为insufficient
   */
  test('Property 7.1: 无数据应标记为insufficient', () => {
    const quality = evaluateDataQuality(0, false);
    expect(quality).toBe('insufficient');
  });

  /**
   * Property 7.2: 少于2周数据应标记为limited
   */
  test('Property 7.2: 少于2周数据应标记为limited', () => {
    const quality = evaluateDataQuality(1, false);
    expect(quality).toBe('limited');
  });

  /**
   * Property 7.3: 2周及以上数据应标记为sufficient
   */
  test('Property 7.3: 2周及以上数据应标记为sufficient', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 10 }),
        (weeks) => {
          const quality = evaluateDataQuality(weeks, false);
          expect(quality).toBe('sufficient');
        }
      ),
      { numRuns: 20 }
    );
  });

  /**
   * Property 7.4: 节假日应标记为holiday_limited
   */
  test('Property 7.4: 节假日应标记为holiday_limited', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        (weeks) => {
          const quality = evaluateDataQuality(weeks, true);
          expect(quality).toBe('holiday_limited');
        }
      ),
      { numRuns: 20 }
    );
  });

  /**
   * Property 7.5: 节假日无数据仍为insufficient
   */
  test('Property 7.5: 节假日无数据仍为insufficient', () => {
    const quality = evaluateDataQuality(0, true);
    expect(quality).toBe('insufficient');
  });
});

describe('预测算法 - 边界条件测试', () => {

  test('单个数据点应返回该值作为预测', () => {
    const result = calculateWeightedPrediction([42]);
    expect(result.predicted).toBe(42);
  });

  test('全零数据应返回零预测', () => {
    const result = calculateWeightedPrediction([0, 0, 0, 0]);
    expect(result.predicted).toBe(0);
  });

  test('大数值应正确处理', () => {
    const result = calculateWeightedPrediction([1000, 1100, 900, 1050]);
    expect(result.predicted).toBeGreaterThan(0);
    expect(result.predicted).toBeLessThan(2000);
  });

  test('最近数据权重更高', () => {
    // 验证权重递减：0.7^0=1, 0.7^1=0.7, 0.7^2=0.49, 0.7^3=0.343
    // 最近数据为200，其他为0
    const result1 = calculateWeightedPrediction([200, 0, 0, 0]);
    // 最近数据为0，其他为200
    const result2 = calculateWeightedPrediction([0, 200, 200, 200]);

    // result1: (200*1 + 0*0.7 + 0*0.49 + 0*0.343) / (1+0.7+0.49+0.343) = 200/2.533 ≈ 79
    // result2: (0*1 + 200*0.7 + 200*0.49 + 200*0.343) / 2.533 = 306.6/2.533 ≈ 121
    // 这个测试用例不对，因为后面三个200加起来权重更大
    
    // 改用更合理的测试：相同总和，但分布不同
    const resultRecent = calculateWeightedPrediction([100, 0]);
    const resultOld = calculateWeightedPrediction([0, 100]);
    
    // resultRecent: 100*1 / (1+0.7) = 100/1.7 ≈ 59
    // resultOld: 100*0.7 / (1+0.7) = 70/1.7 ≈ 41
    expect(resultRecent.predicted).toBeGreaterThan(resultOld.predicted);
  });
});

import { describe, it, expect } from 'vitest';
import { optimizePrompt, optimizeForModel } from './promptOptimizer';

describe('Prompt Optimizer', () => {
  describe('optimizePrompt', () => {
    it('should remove filler words', () => {
      const result = optimizePrompt('Could you please explain what is AI?');
      expect(result.optimizedPrompt).not.toContain('Could you please');
      expect(result.tokensSaved).toBeGreaterThan(0);
      expect(result.strategies).toContain('Filler word removal');
    });

    it('should apply template matching for explain pattern', () => {
      const result = optimizePrompt('Explain what is machine learning');
      expect(result.optimizedPrompt).toContain('Explain:');
      expect(result.strategies).toContain('Template matching');
    });

    it('should apply template matching for compare pattern', () => {
      const result = optimizePrompt('Compare Python and JavaScript');
      expect(result.optimizedPrompt).toContain('vs');
      expect(result.strategies).toContain('Template matching');
    });

    it('should calculate token savings correctly', () => {
      const result = optimizePrompt('Could you please tell me what is the difference between A and B?');
      expect(result.originalTokens).toBeGreaterThan(result.optimizedTokens);
      expect(result.tokensSaved).toBe(result.originalTokens - result.optimizedTokens);
      expect(result.savingsPercentage).toBeGreaterThan(0);
      expect(result.savingsPercentage).toBeLessThanOrEqual(100);
    });

    it('should handle prompts with no optimization needed', () => {
      const result = optimizePrompt('Explain: AI');
      expect(result.optimizedPrompt).toBe('Explain: AI');
      expect(result.tokensSaved).toBe(0);
      expect(result.savingsPercentage).toBe(0);
    });
  });

  describe('optimizeForModel', () => {
    it('should optimize for Claude (anthropic)', () => {
      const result = optimizeForModel('Hello, please explain AI. Thank you!', 'anthropic');
      expect(result).not.toContain('Hello');
      expect(result).not.toContain('Thank you');
      // Note: 'please' in middle of sentence is not removed, only at start
      expect(result.trim()).toBe('please explain AI.');
    });

    it('should optimize for GPT (openai)', () => {
      const result = optimizeForModel('Please explain AI', 'openai');
      expect(result).not.toContain('Please');
    });

    it('should handle unknown providers gracefully', () => {
      const result = optimizeForModel('Please explain AI', 'unknown');
      expect(result).toBeTruthy();
    });
  });

  describe('Token estimation', () => {
    it('should estimate tokens reasonably', () => {
      const shortPrompt = optimizePrompt('Hi');
      const longPrompt = optimizePrompt('This is a much longer prompt with many more words and tokens to estimate');
      
      expect(longPrompt.originalTokens).toBeGreaterThan(shortPrompt.originalTokens);
    });
  });

  describe('Real-world scenarios', () => {
    it('should optimize verbose user prompts significantly', () => {
      const verbosePrompt = 'Could you please explain to me in detail what is the difference between Python and JavaScript programming languages?';
      const result = optimizePrompt(verbosePrompt);
      
      expect(result.tokensSaved).toBeGreaterThan(0);
      expect(result.savingsPercentage).toBeGreaterThan(10); // At least 10% savings
      expect(result.optimizedPrompt.length).toBeLessThan(verbosePrompt.length);
    });

    it('should preserve meaning in optimized prompts', () => {
      const result = optimizePrompt('Can you please write a summary of this article?');
      expect(result.optimizedPrompt.toLowerCase()).toContain('summar');
      expect(result.optimizedPrompt.toLowerCase()).toContain('article');
    });
  });
});

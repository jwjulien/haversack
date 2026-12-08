// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdownToHtml, stripMarkdown } from './markdown';

  describe('renderMarkdownToHtml (marked + DOMPurify)', () => {
    it('returns empty string for blank or nullish input', () => {
      expect(renderMarkdownToHtml(null)).toBe('');
      expect(renderMarkdownToHtml(undefined)).toBe('');
      expect(renderMarkdownToHtml('   \n  ')).toBe('');
    });

    it('renders headings, paragraphs, line breaks, and inline formatting', () => {
      const html = renderMarkdownToHtml(
        '## Tips\nBring **bug spray** and *layers*.\nCheck `site 64W` ~~old~~.',
      );
      expect(html).toContain('<h2>Tips</h2>');
      expect(html).toContain('<strong>bug spray</strong>');
      expect(html).toContain('<em>layers</em>');
      expect(html).toContain('<code>site 64W</code>');
      expect(html).toContain('<del>old</del>');
      expect(html).toContain('<br>');
    });

      it('renders GFM task checklists, ordered lists, blockquotes, and tables', () => {
        const md = [
          '- [x] Book ferry',
          '- [ ] Pack rain shell',
          '',
          '1. First stop',
          '2. Second stop',
          '',
          '> Great view at sunset',
          '',
          '| Site | Shade |',
          '| --- | --- |',
          '| 64W | Low |',
        ].join('\n');
        const html = renderMarkdownToHtml(md);
        expect(html).toContain('type="checkbox"');
        expect(html).toContain('checked=""');
        expect(html).toContain('Book ferry');
        expect(html).toContain('<ol>');
        expect(html).toContain('<blockquote>');
        expect(html).toContain('<table>');
        expect(html).toContain('<td>64W</td>');
      });

        it('renders safe external links with target/rel and strips XSS and javascript: URLs', () => {
          const html = renderMarkdownToHtml(
            'Visit [NPS](https://nps.gov) or https://example.com/trail. <script>alert(1)</script> [bad](javascript:alert(2))',
          );
          expect(html).toContain('<a href="https://nps.gov" target="_blank" rel="noopener noreferrer">NPS</a>');
          expect(html).toContain(
            '<a href="https://example.com/trail" target="_blank" rel="noopener noreferrer">https://example.com/trail</a>',
          );
          expect(html).not.toContain('<script>');
          expect(html).not.toContain('alert(1)');
          expect(html).not.toContain('javascript:');
        });

        it('strips markdown cleanly for single-line previews', () => {
          expect(
            stripMarkdown('## Best Season\n- [x] **Fall** is great ([map](https://example.com))'),
          ).toBe('Best Season Fall is great (map)');
        });
      });

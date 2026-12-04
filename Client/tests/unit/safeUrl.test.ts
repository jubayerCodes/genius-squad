import { describe, expect, it } from 'vitest';
import { sanitizeExternalHref, sanitizeImageSrc } from '../../src/lib/safeUrl';
import { INITIAL_COURSES } from '../../src/data/mockData';

describe('safeUrl sanitization & public bundle secret hygiene', () => {
  it('permits only http(s) links in sanitizeExternalHref and blocks javascript/data URIs', () => {
    expect(sanitizeExternalHref('https://facebook.com/groups/test')).toBe(
      'https://facebook.com/groups/test'
    );
    expect(sanitizeExternalHref('http://localhost:3000/test')).toBe('http://localhost:3000/test');
    expect(sanitizeExternalHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeExternalHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeExternalHref('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeExternalHref('')).toBeNull();
  });

  it('permits safe local upload/asset paths and http(s) images while blocking traversal/XSS URIs', () => {
    expect(sanitizeImageSrc('/uploads/courses/demo.png')).toBe('/uploads/courses/demo.png');
    expect(sanitizeImageSrc('/assets/course-study.jpg')).toBe('/assets/course-study.jpg');
    expect(sanitizeImageSrc('/api/v1/payment-settings/qr/bkash?v=123', '')).toBe(
      '/api/v1/payment-settings/qr/bkash?v=123'
    );
    expect(sanitizeImageSrc('https://cdn.example.com/thumb.webp')).toBe(
      'https://cdn.example.com/thumb.webp'
    );
    expect(sanitizeImageSrc('javascript:alert(1)')).toBe('/assets/course-study.jpg');
    expect(sanitizeImageSrc('/uploads/../secret.png')).toBe('/assets/course-study.jpg');
    expect(sanitizeImageSrc('/api/v1/payment-settings/qr/../secret', '')).toBe('');
    expect(sanitizeImageSrc('//evil.example/img.png')).toBe('/assets/course-study.jpg');
    expect(sanitizeImageSrc('null')).toBe('/assets/course-study.jpg');
  });

  it('does not hardcode private Facebook group URLs in public INITIAL_COURSES client bundle', () => {
    for (const course of INITIAL_COURSES) {
      expect(course.privateGroupUrl).toBeUndefined();
    }
  });
});

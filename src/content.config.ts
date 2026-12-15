import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const events = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
  schema: z.object({
    title: z.string(),
    start: z.coerce.string(),
    end: z.coerce.string().optional(),
    location: z.string().optional().default(''),
    image: z.string().optional().default(''),
    gallery: z.array(z.string()).optional().default([]),
    ticketUrl: z.string().optional().default(''),
    source: z.string().optional(),
    instagramUrl: z.string().optional(),
    draft: z.boolean().optional().default(false),
  }),
});

export const collections = { events };

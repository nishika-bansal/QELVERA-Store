import 'dotenv/config';
import { query, withTransaction, closePool } from '../config/postgres.js';
import { slugify } from '../utils/slug.js';

const demo = [
  ['Ivory Silk Gown', 'Western', 18500],
  ['Champagne Lehenga', 'Bridal', 64000],
  ['Noir Cape Dress', 'Western', 22000],
  ['Gold Zari Saree', 'Ethnic', 31000],
  ['Nude Draped Kurta Set', 'Ethnic', 14500],
  ['Pearl Bridal Ensemble', 'Bridal', 89000]
];

try {
  if (process.argv[2] === '--remove') {
    const result = await query('delete from public.products where is_demo = true');
    console.log(`Removed ${result.rowCount} demo products`);
  } else {
    await withTransaction(async client => {
      const cats = {};
      for (const name of ['Bridal', 'Ethnic', 'Western']) {
        const result = await client.query(
          `insert into public.categories (name, slug, is_published)
           values ($1,$2,true)
           on conflict (slug) do update set name = excluded.name, updated_at = now()
           returning id`,
          [name, slugify(name)]
        );
        cats[name] = result.rows[0].id;
      }
      for (const [name, category, price] of demo) {
        await client.query(
          `insert into public.products
           (name, slug, price, category_id, sizes, stock, is_published, is_demo, is_new_arrival, description)
           values ($1,$2,$3,$4,$5::jsonb,10,true,true,true,$6)
           on conflict (slug) do update set
             name = excluded.name, price = excluded.price, category_id = excluded.category_id,
             sizes = excluded.sizes, stock = excluded.stock, is_published = true,
             is_demo = true, is_new_arrival = true, description = excluded.description,
             updated_at = now()`,
          [name, slugify(name), price, cats[category], JSON.stringify(['XS','S','M','L']), 'Demo product for development only.']
        );
      }
    });
    console.log('Demo data added. Remove later: npm run seed:demo -- --remove');
  }
} finally {
  await closePool();
}

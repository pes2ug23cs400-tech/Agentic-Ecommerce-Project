// Inserts a few sample products when the catalogue is empty.
import { Product } from "../src/models/Product.js";
import { run } from "./_db.js";

const img = (t) => `https://placehold.co/600x600/222/eee?text=${encodeURIComponent(t)}`;
const sample = [
  ["iPhone 15", "6.1-inch display, A16 chip, 48MP camera.", 69999, "mobiles", 25],
  ["Galaxy S24", "AMOLED 120Hz display, Snapdragon 8 Gen 3.", 64999, "mobiles", 30],
  ["Redmi Note 13", "108MP camera and fast charging.", 15999, "mobiles", 80],
  ["MacBook Air M2", "13.6-inch Liquid Retina, 8GB/256GB.", 99999, "Laptops", 12],
  ["ThinkPad E14", "Core i5, 16GB RAM, 512GB SSD.", 59999, "Laptops", 18],
  ["Canon EOS R50", "Mirrorless camera with 4K video.", 69999, "Cameras", 9],
  ["GoPro Hero 12", "Waterproof action camera, 5.3K.", 39999, "Cameras", 20],
  ["Sony WH-1000XM5", "Industry-leading noise cancelling headphones.", 24999, "HeadPhones", 35],
  ["boAt Rockerz 450", "Wireless on-ear headphones, 15h battery.", 1499, "HeadPhones", 150],
].map(([title, description, price, category, qty]) => ({ title, description, price, category, qty, imgSrc: img(title) }));

await run(async () => {
  if (await Product.estimatedDocumentCount()) return console.log("Products already exist – nothing to do");
  await Product.insertMany(sample);
  console.log(`Inserted ${sample.length} products`);
});

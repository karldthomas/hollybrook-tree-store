/** Fictional seeded catalog shared by local mock mode, reset, and deployment seeding. */
import type { Product } from '@/lib/types'

export const products: Product[] = [
  {
    productId: 'fraser-fir-6',
    name: 'Fraser Fir',
    description:
      'Our most requested tree. Soft, silvery-green needles that hold on well through January, sturdy upturned branches for heavier ornaments, and a light, clean scent.',
    height: '6–7 ft',
    price: 8900,
    imageS3Key: 'trees/fraser-fir-6/primary.jpg',
    availableQuantity: 14,
    reservationState: 'AVAILABLE',
  },
  {
    productId: 'douglas-fir-7',
    name: 'Douglas Fir',
    description:
      'A full, classic cone shape with dense, glossy needles and the sweetest fragrance on the lot. Branches are a little softer, so it suits lighter ornaments and garland.',
    height: '7–8 ft',
    price: 7900,
    imageS3Key: 'trees/douglas-fir-7/primary.jpg',
    availableQuantity: 22,
    reservationState: 'AVAILABLE',
  },
  {
    productId: 'noble-fir-8',
    name: 'Noble Fir',
    description:
      'Tiered, open branches with plenty of room between layers to show off ornaments. Blue-green needles and excellent needle retention make it a favorite for tall ceilings.',
    height: '8–9 ft',
    price: 13900,
    imageS3Key: 'trees/noble-fir-8/primary.jpg',
    availableQuantity: 3,
    reservationState: 'LOW_STOCK',
  },
  {
    productId: 'balsam-fir-5',
    name: 'Balsam Fir',
    description:
      'The traditional northern fir with a deep, resin-rich scent. Slender and dark green — a good fit for apartments, entryways, and corners.',
    height: '5–6 ft',
    price: 6400,
    imageS3Key: 'trees/balsam-fir-5/primary.jpg',
    availableQuantity: 9,
    reservationState: 'AVAILABLE',
  },
  {
    productId: 'nordmann-fir-9',
    name: 'Nordmann Fir',
    description:
      'A statement tree for vaulted rooms. Broad, symmetrical, and very forgiving — the needles are soft to the touch and barely drop, even in warm homes.',
    height: '9–10 ft',
    price: 18900,
    imageS3Key: 'trees/nordmann-fir-9/primary.jpg',
    availableQuantity: 2,
    reservationState: 'LOW_STOCK',
  },
  {
    productId: 'blue-spruce-potted',
    name: 'Potted Blue Spruce',
    description:
      'Grown in a 15-gallon pot so it can be planted outdoors after the holidays. Striking powder-blue color and stiff branches. Keep indoors for no more than ten days.',
    height: '3–4 ft',
    price: 7200,
    imageS3Key: 'trees/blue-spruce-potted/primary.jpg',
    availableQuantity: 0,
    reservationState: 'SOLD_OUT',
  },
  {
    productId: 'scotch-pine-6',
    name: 'Scotch Pine',
    description:
      'Long-lasting and budget friendly, with bright green needles and strong branches. Every remaining tree is currently held in pending orders.',
    height: '6–7 ft',
    price: 5900,
    imageS3Key: 'trees/scotch-pine-6/primary.jpg',
    availableQuantity: 0,
    reservationState: 'RESERVED',
  },
  {
    productId: 'tabletop-fraser-2',
    name: 'Tabletop Fraser Fir',
    description:
      'A small Fraser fir for desks, dorms, and dining tables. Comes mounted in a wooden stand so it is ready to decorate the moment you get it home.',
    height: '2–3 ft',
    price: 3400,
    imageS3Key: 'trees/tabletop-fraser-2/primary.jpg',
    availableQuantity: 30,
    reservationState: 'AVAILABLE',
  },
]

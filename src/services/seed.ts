import { count } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  categories,
  chatbotFaqs,
  coupons,
  productAttributes,
  productImages,
  productSpecifications,
  products,
  reviews,
  siteSettings,
} from '../db/schema.ts';

let seedChecked = false;
let seedPromise: Promise<void> | null = null;

export async function ensureDemoCatalogSeeded(): Promise<void> {
  if (seedChecked) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const existing = await db.select({ total: count() }).from(categories);
      if (Number(existing[0]?.total ?? 0) > 0) {
        seedChecked = true;
        return;
      }

      const categoryData = [
        { name: 'Cricket Equipment', slug: 'cricket-equipment', sportTag: 'cricket', imageUrl: '/src/assets/images/cat_cricket_gear_1797246551127.jpg', description: 'English willow bats, practice nets, leather match balls, and protective gear.', sortOrder: 1 },
        { name: 'Football Equipment', slug: 'football-equipment', sportTag: 'football', imageUrl: '/src/assets/images/cat_football_goal_1797246551051.jpg', description: 'Aluminum portable goals, match footballs, agility cones, and pitch training systems.', sortOrder: 2 },
        { name: 'Basketball Equipment', slug: 'basketball-equipment', sportTag: 'basketball', imageUrl: '/src/assets/images/cat_basketball_stand_1797246551319.jpg', description: 'Portable wheeled stands, fixed poles, polycarbonate backboards, and courtside gear.', sortOrder: 3 },
        { name: 'Badminton Equipment', slug: 'badminton-equipment', sportTag: 'badminton', imageUrl: '/src/assets/images/cat_racquet_court_1797246551977.jpg', description: 'Carbon rackets, tournament posts, nets, and feather shuttlecocks.', sortOrder: 4 },
        { name: 'Volleyball Equipment', slug: 'volleyball-equipment', sportTag: 'volleyball', imageUrl: '', description: 'Tournament net systems, outdoor tension posts, and match volleyballs.', sortOrder: 5 },
        { name: 'Athletics Equipment', slug: 'athletics-equipment', sportTag: 'athletics', imageUrl: '', description: 'Track hurdles, relay batons, starting blocks, and field training markers.', sortOrder: 6 },
        { name: 'Gym and Fitness Equipment', slug: 'gym-and-fitness-equipment', sportTag: 'fitness', imageUrl: '/src/assets/images/cat_fitness_gym_1797246551459.jpg', description: 'Hex dumbbells, cast iron kettlebells, Olympic plates, and functional rigs.', sortOrder: 7 },
        { name: 'Sports Flooring', slug: 'sports-flooring', sportTag: 'flooring', imageUrl: '', description: 'Interlocking rubber gym tiles, synthetic badminton mats, and turf surfaces.', sortOrder: 8 },
        { name: 'Sports Infrastructure', slug: 'sports-infrastructure', sportTag: 'infrastructure', imageUrl: '', description: 'Team dugouts, stadium seating, perimeter netting, and ground poles.', sortOrder: 9 },
        { name: 'Scoreboards and Display Systems', slug: 'scoreboards-and-display-systems', sportTag: 'infrastructure', imageUrl: '', description: 'Portable LED multisport scoreboards and manual flip score indicators.', sortOrder: 10 },
        { name: 'Training Equipment', slug: 'training-equipment', sportTag: 'training', imageUrl: '', description: 'Speed ladders, agility cones, rebounders, and coaching kits.', sortOrder: 11 },
        { name: 'Sports Accessories', slug: 'sports-accessories', sportTag: 'accessories', imageUrl: '', description: 'Ball pumps, kit bags, whistles, captain armbands, and line marking tape.', sortOrder: 12 },
      ];

      const insertedCats = await db.insert(categories).values(categoryData).returning();
      const catBySlug = Object.fromEntries(insertedCats.map((c) => [c.slug, c.id]));

      const demoProducts = [
        {
          sku: 'RC-DEMO-BB-01',
          name: 'Pro Portable Outdoor Basketball Stand (Height Adjustable)',
          slug: 'pro-portable-outdoor-basketball-stand',
          brand: 'Redicon Pro',
          categoryId: catBySlug['basketball-equipment'],
          sport: 'Basketball',
          shortDescription: 'Sample Catalog Item: Heavy-duty wheeled portable basketball hoop with polycarbonate backboard for outdoor courts.',
          description: 'Demonstration product record for Redicon Concepts. Engineered with a wheeled ballast base fillable with sand or water, powder-coated steel upright pole, and shatter-resistant polycarbonate backboard for outdoor practice.',
          dimensions: 'Backboard 112 x 72 cm · Adjustable Rim Height 2.30m – 3.05m',
          material: 'Powder-coated Q195 Steel, Polycarbonate Backboard, HDPE Base',
          applications: 'Outdoor home courts, school playgrounds, residential clubs, and academy practice.',
          priceInr: 24999,
          discountPriceInr: 21499,
          stockQty: 14,
          isFeatured: true,
          isBestseller: true,
          isNewArrival: false,
          isDemoData: true,
          avgRating: '4.80',
          reviewCount: 2,
          image: '/src/assets/images/cat_basketball_stand_1797246551319.jpg',
          specs: [
            ['Installation Type', 'Portable with Built-in Transport Wheels'],
            ['Environment', 'Outdoor & Indoor Weatherproof'],
            ['Rim Height Range', '230 cm to 305 cm (Regulation)'],
            ['Base Ballast Capacity', '110 Liters Water / 140 kg Sand'],
          ],
          attrs: {
            sport: 'basketball',
            equipmentType: 'basketball_stand',
            isPortable: true,
            environment: 'outdoor',
            skillLevel: 'all',
            isHeavyDuty: true,
            materialNormalized: 'steel polycarbonate',
            ageGroup: 'all',
            keywords: 'portable basketball stand hoop outdoor wheeled adjustable',
          },
        },
        {
          sku: 'RC-DEMO-BB-02',
          name: 'Fixed In-Ground Arena Basketball Pole System',
          slug: 'fixed-in-ground-arena-basketball-pole',
          brand: 'Redicon Infra',
          categoryId: catBySlug['basketball-equipment'],
          sport: 'Basketball',
          shortDescription: 'Sample Catalog Item: Permanent concrete-embedded steel basketball pole for institutional courts.',
          description: 'Demonstration product record for Redicon Concepts. Designed for permanent in-ground concrete installation in schools and sports complexes. Not portable.',
          dimensions: '150 x 150 mm Square Pole · 180 x 105 cm Toughened Glass Board',
          material: 'Galvanized Structural Steel & 12mm Tempered Glass',
          applications: 'Permanent municipal courts, university campuses, and championship venues.',
          priceInr: 58000,
          discountPriceInr: 52500,
          stockQty: 6,
          isFeatured: false,
          isBestseller: false,
          isNewArrival: true,
          isDemoData: true,
          avgRating: '4.90',
          reviewCount: 1,
          image: '/src/assets/images/cat_basketball_stand_1797246551319.jpg',
          specs: [
            ['Installation Type', 'Fixed In-Ground Concrete Anchor'],
            ['Environment', 'Outdoor'],
            ['Backboard', '12mm Tempered Safety Glass'],
          ],
          attrs: {
            sport: 'basketball',
            equipmentType: 'basketball_stand',
            isPortable: false,
            environment: 'outdoor',
            skillLevel: 'professional',
            isHeavyDuty: true,
            materialNormalized: 'steel tempered glass',
            ageGroup: 'senior',
            keywords: 'fixed in-ground basketball pole arena institutional',
          },
        },
        {
          sku: 'RC-DEMO-FB-01',
          name: 'Freestanding Aluminum Football Goal 12x6ft + Training Kit',
          slug: 'freestanding-aluminum-football-goal-12x6',
          brand: 'Redicon Match',
          categoryId: catBySlug['football-equipment'],
          sport: 'Football',
          shortDescription: 'Sample Catalog Item: Weatherproof aluminum 7-a-side football goal with HDPE net and training cones.',
          description: 'Demonstration product record for Redicon Concepts. Lightweight yet rigid 80mm aluminum frame with folding side frames for easy relocation on turf or grass pitches.',
          dimensions: '3.66m (12ft) W x 1.83m (6ft) H',
          material: '6063-T5 Anodized Aluminum Frame, 3mm Braided HDPE Net',
          applications: 'Youth academies, turf arenas, 7-a-side leagues, and school training fields.',
          priceInr: 32500,
          discountPriceInr: 28900,
          stockQty: 9,
          isFeatured: true,
          isBestseller: true,
          isNewArrival: false,
          isDemoData: true,
          avgRating: '4.70',
          reviewCount: 1,
          image: '/src/assets/images/cat_football_goal_1797246551051.jpg',
          specs: [
            ['Goal Dimensions', '12ft x 6ft (3.66m x 1.83m)'],
            ['Portability', 'Freestanding Portable'],
            ['Frame Finish', 'Powder-Coated White Aluminum'],
          ],
          attrs: {
            sport: 'football',
            equipmentType: 'football_goal',
            isPortable: true,
            environment: 'outdoor',
            skillLevel: 'all',
            isHeavyDuty: true,
            materialNormalized: 'aluminum hdpe',
            ageGroup: 'all',
            keywords: 'portable football goal soccer net turf outdoor',
          },
        },
        {
          sku: 'RC-DEMO-CR-01',
          name: 'Grade-A English Willow Match Cricket Kit Bundle',
          slug: 'grade-a-english-willow-cricket-kit',
          brand: 'Redicon Willow',
          categoryId: catBySlug['cricket-equipment'],
          sport: 'Cricket',
          shortDescription: 'Sample Catalog Item: Hand-selected English willow bat with leather match ball, batting pads, and helmet.',
          description: 'Demonstration product record for Redicon Concepts. Balanced full-profile English willow cricket bat paired with 4-piece alum-tanned match ball, high-density foam leg guards, and steel-grill helmet.',
          dimensions: 'Short Handle (SH) · Bat Weight 1160g – 1210g',
          material: 'Grade-A English Willow, Alum-Tanned Leather, High-Impact ABS',
          applications: 'Club cricket matches, net practice sessions, and competitive tournaments.',
          priceInr: 18500,
          discountPriceInr: 15999,
          stockQty: 22,
          isFeatured: true,
          isBestseller: true,
          isNewArrival: true,
          isDemoData: true,
          avgRating: '4.85',
          reviewCount: 1,
          image: '/src/assets/images/cat_cricket_gear_1797246551127.jpg',
          specs: [
            ['Willow Grade', 'Grade-A English Willow'],
            ['Bat Size', 'Senior Short Handle'],
            ['Includes', 'Bat, 4-Piece Ball, Pads, Helmet'],
          ],
          attrs: {
            sport: 'cricket',
            equipmentType: 'cricket_bat',
            isPortable: true,
            environment: 'both',
            skillLevel: 'professional',
            isHeavyDuty: false,
            materialNormalized: 'english willow leather',
            ageGroup: 'senior',
            keywords: 'cricket bat english willow pads helmet leather ball',
          },
        },
        {
          sku: 'RC-DEMO-GYM-01',
          name: 'Commercial Hex Dumbbell & Cast Iron Kettlebell Strength Pack',
          slug: 'commercial-hex-dumbbell-kettlebell-pack',
          brand: 'Redicon Iron',
          categoryId: catBySlug['gym-and-fitness-equipment'],
          sport: 'Fitness',
          shortDescription: 'Sample Catalog Item: Anti-roll virgin rubber hex dumbbells, matte kettlebells, and interlocking mats.',
          description: 'Demonstration product record for Redicon Concepts. Complete functional training starter bundle designed for commercial gyms, athletic conditioning rooms, and home strength studios.',
          dimensions: 'Dumbbells 5kg–20kg Pairs · Kettlebells 8kg, 16kg, 24kg',
          material: 'Virgin Rubber Encased Cast Iron, Knurled Chrome Handles',
          applications: 'Commercial fitness studios, sports conditioning centers, and home gyms.',
          priceInr: 34000,
          discountPriceInr: 29500,
          stockQty: 11,
          isFeatured: true,
          isBestseller: false,
          isNewArrival: true,
          isDemoData: true,
          avgRating: '4.75',
          reviewCount: 1,
          image: '/src/assets/images/cat_fitness_gym_1797246551459.jpg',
          specs: [
            ['Handle Type', 'Contoured Chrome Knurled Grip'],
            ['Coating', 'Low-Odor Virgin Rubber'],
            ['Environment', 'Indoor Gym'],
          ],
          attrs: {
            sport: 'fitness',
            equipmentType: 'dumbbell',
            isPortable: true,
            environment: 'indoor',
            skillLevel: 'all',
            isHeavyDuty: true,
            materialNormalized: 'cast iron rubber',
            ageGroup: 'senior',
            keywords: 'gym fitness dumbbell kettlebell weights barbell flooring',
          },
        },
        {
          sku: 'RC-DEMO-BD-01',
          name: 'Tournament Wheeled Badminton Net Post System & Racket Set',
          slug: 'tournament-wheeled-badminton-net-post-set',
          brand: 'Redicon Court',
          categoryId: catBySlug['badminton-equipment'],
          sport: 'Badminton',
          shortDescription: 'Sample Catalog Item: Weighted mobile badminton post system with knotless net and carbon rackets.',
          description: 'Demonstration product record for Redicon Concepts. Designed for multi-purpose indoor sports halls where floor anchors cannot be drilled. Heavy cast base with non-marking rubber wheels.',
          dimensions: 'Regulation 1.55m Post Height · 6.1m Net Length',
          material: 'Powder-Coated Steel Posts, Carbon Graphite Rackets',
          applications: 'Indoor badminton courts, school auditoriums, and community sports halls.',
          priceInr: 19200,
          discountPriceInr: 16800,
          stockQty: 16,
          isFeatured: true,
          isBestseller: true,
          isNewArrival: false,
          isDemoData: true,
          avgRating: '4.65',
          reviewCount: 1,
          image: '/src/assets/images/cat_racquet_court_1797246551977.jpg',
          specs: [
            ['Base Type', 'Weighted Portable with Non-Marking Wheels'],
            ['Environment', 'Indoor Court'],
            ['Net Spec', 'BWF Standard Tension Cord'],
          ],
          attrs: {
            sport: 'badminton',
            equipmentType: 'badminton_net',
            isPortable: true,
            environment: 'indoor',
            skillLevel: 'all',
            isHeavyDuty: true,
            materialNormalized: 'steel carbon graphite',
            ageGroup: 'all',
            keywords: 'badminton net post portable indoor racket shuttlecock',
          },
        },
        {
          sku: 'RC-DEMO-TR-01',
          name: 'Pro Agility Speed Ladder, Cones & Hurdle Coaching Kit',
          slug: 'pro-agility-speed-ladder-cones-kit',
          brand: 'Redicon Train',
          categoryId: catBySlug['training-equipment'],
          sport: 'Training',
          shortDescription: 'Sample Catalog Item: 6m flat-rung agility ladder, 20 saucer cones, and 6 adjustable speed hurdles.',
          description: 'Demonstration product record for Redicon Concepts. Multi-sport footwork and conditioning set suited for football, cricket, athletics, and badminton warm-ups.',
          dimensions: '6m Ladder · 6 Hurdles (15–30cm) · 20 Cones',
          material: 'Shatterproof PP Polymer & Heavy Nylon Webbing',
          applications: 'Outdoor turf, indoor halls, coaching academies, and school drills.',
          priceInr: 3499,
          discountPriceInr: 2899,
          stockQty: 45,
          isFeatured: false,
          isBestseller: true,
          isNewArrival: true,
          isDemoData: true,
          avgRating: '4.80',
          reviewCount: 0,
          image: '/src/assets/images/hero_sports_arena_1797246550593.jpg',
          specs: [
            ['Portability', 'Includes Zippered Carry Bag'],
            ['Environment', 'Indoor & Outdoor'],
            ['Total Pieces', '27-Piece Coaching Set'],
          ],
          attrs: {
            sport: 'training',
            equipmentType: 'agility_kit',
            isPortable: true,
            environment: 'both',
            skillLevel: 'all',
            isHeavyDuty: false,
            materialNormalized: 'polymer nylon',
            ageGroup: 'all',
            keywords: 'agility ladder cones hurdle training speed conditioning',
          },
        },
      ];

      for (const item of demoProducts) {
        const [inserted] = await db
          .insert(products)
          .values({
            sku: item.sku,
            name: item.name,
            slug: item.slug,
            brand: item.brand,
            categoryId: item.categoryId,
            sport: item.sport,
            shortDescription: item.shortDescription,
            description: item.description,
            dimensions: item.dimensions,
            material: item.material,
            applications: item.applications,
            priceInr: item.priceInr,
            discountPriceInr: item.discountPriceInr,
            stockQty: item.stockQty,
            isFeatured: item.isFeatured,
            isBestseller: item.isBestseller,
            isNewArrival: item.isNewArrival,
            isDemoData: item.isDemoData,
            avgRating: item.avgRating,
            reviewCount: item.reviewCount,
          })
          .returning();

        await db.insert(productImages).values({
          productId: inserted.id,
          imageUrl: item.image,
          altText: item.name,
          isPrimary: true,
          sortOrder: 0,
        });

        await db.insert(productSpecifications).values(
          item.specs.map(([specKey, specValue], idx) => ({
            productId: inserted.id,
            specKey,
            specValue,
            sortOrder: idx,
          })),
        );

        await db.insert(productAttributes).values({
          productId: inserted.id,
          ...item.attrs,
        });

        if (item.sku === 'RC-DEMO-BB-01') {
          await db.insert(reviews).values([
            {
              productId: inserted.id,
              reviewerName: 'Rohan Deshmukh',
              reviewerEmail: 'rohan.demo@example.com',
              rating: 5,
              title: 'Solid outdoor stand for our society court',
              comment: 'Sample demonstration review: Easy to wheel into position and very stable once the base is filled.',
              isVerifiedPurchase: true,
              moderationStatus: 'approved',
            },
            {
              productId: inserted.id,
              reviewerName: 'Ananya Kulkarni',
              reviewerEmail: 'ananya.demo@example.com',
              rating: 5,
              title: 'Great height adjustment for junior and senior practice',
              comment: 'Sample demonstration review: Smooth height lock and clean polycarbonate bounce.',
              isVerifiedPurchase: true,
              moderationStatus: 'approved',
            },
          ]);
        }
      }

      await db.insert(coupons).values([
        { code: 'REDICON10', discountType: 'percent', discountValue: 10, minOrderInr: 2000, maxDiscountInr: 2500, isActive: true },
        { code: 'ACADEMY500', discountType: 'flat', discountValue: 500, minOrderInr: 5000, maxDiscountInr: 500, isActive: true },
      ]);

      await db.insert(chatbotFaqs).values([
        {
          questionPattern: 'Shipping and delivery timelines across India',
          keywords: 'shipping,delivery,dispatch,mumbai,time,days,courier,freight',
          category: 'shipping',
          answer: 'Standard orders dispatch from Mumbai within 2–4 business days. Delivery typically takes 3–7 days across India depending on PIN code and equipment weight. Free shipping applies on eligible orders above ₹5,000.',
          actionLabel: 'View Shipping Policy',
          actionUrl: '/policies.html#shipping',
          sortOrder: 1,
        },
        {
          questionPattern: 'Accepted payment methods and Razorpay security',
          keywords: 'payment,razorpay,upi,card,netbanking,cod,cash on delivery,gst',
          category: 'payment',
          answer: 'We accept UPI, Credit/Debit Cards, and Net Banking securely via Razorpay. GST invoicing is supported during checkout. Cash on Delivery availability depends on current company approval and order eligibility.',
          actionLabel: 'Go to Checkout',
          actionUrl: '/checkout.html',
          sortOrder: 2,
        },
        {
          questionPattern: 'Returns, replacements, and warranty',
          keywords: 'return,refund,replace,replacement,damage,defect,warranty',
          category: 'returns',
          answer: 'Unused items in original packaging are eligible for review under our Return & Replacement Policy for manufacturing defects or transit damage. Please inspect heavy infrastructure deliveries upon arrival.',
          actionLabel: 'Return Policy',
          actionUrl: '/policies.html#returns',
          sortOrder: 3,
        },
        {
          questionPattern: 'Contact Redicon Concepts Mumbai support',
          keywords: 'contact,phone,call,email,whatsapp,support,mumbai,address,bulk,quote',
          category: 'contact',
          answer: 'You can reach Redicon Concepts Mumbai at 022 24101144 or 8424022111, email rediconconcepts@gmail.com, or message us directly on WhatsApp for bulk school/club quotes.',
          actionLabel: 'Contact Page',
          actionUrl: '/contact.html',
          sortOrder: 4,
        },
        {
          questionPattern: 'Order status and tracking',
          keywords: 'track,order,status,where,awb,shipment',
          category: 'orders',
          answer: 'To check live order status, please sign in to your Account Orders page or use the Order Tracking page with your Order Number and Email.',
          actionLabel: 'Track Order',
          actionUrl: '/track-order.html',
          sortOrder: 5,
        },
      ]);

      await db.insert(siteSettings).values([
        {
          settingKey: 'announcement_bar',
          settingValue: JSON.stringify({
            text: 'Mumbai Dispatch Across India · Bulk Institutional & Academy Pricing Available · Use Code REDICON10 (Demo)',
            ctaLabel: 'Explore Catalogue',
            ctaUrl: '/shop.html',
          }),
        },
        {
          settingKey: 'hero_banner',
          settingValue: JSON.stringify({
            kicker: 'REDICON CONCEPTS · MUMBAI',
            headline: 'Professional Sports Equipment & Ground Infrastructure',
            subheadline: 'Precision-built match gear, portable court systems, and institutional training equipment engineered for Indian academies, clubs, and stadiums.',
            imageUrl: '/src/assets/images/hero_sports_arena_1797246550593.jpg',
            primaryCtaLabel: 'Shop All Equipment',
            primaryCtaUrl: '/shop.html',
            secondaryCtaLabel: 'Try AI Product Finder',
            secondaryCtaUrl: '/ai-finder.html',
          }),
        },
        {
          settingKey: 'contact_info',
          settingValue: JSON.stringify({
            companyName: 'Redicon Concepts',
            city: 'Mumbai, Maharashtra, India',
            phoneLandline: '022 24101144',
            phoneMobile: '8424022111',
            email: 'rediconconcepts@gmail.com',
            whatsapp: '918424022111',
            addressNote: 'Verified showroom & warehouse address will be published upon administrator confirmation.',
            codEnabled: false,
            logoUrl: '/assets/aistudio/images_1c7e6877.png',
          }),
        },
        {
          settingKey: 'policies',
          settingValue: JSON.stringify({
            shipping: 'Template Policy (Pending Owner Final Approval): Orders are dispatched from Mumbai within 2–4 business days. Standard shipping is ₹199 and waived on orders above ₹5,000. Heavy sports infrastructure is quoted by freight zone.',
            returns: 'Template Policy (Pending Owner Final Approval): Items may be returned or replaced within 7 days of delivery for manufacturing defects or transit damage, provided original packaging is intact.',
            privacy: 'Template Policy (Pending Owner Final Approval): Redicon Concepts collects only the contact, shipping, and GST information required to process orders and support requests. Payment card details are never stored on our servers.',
            terms: 'Template Policy (Pending Owner Final Approval): All prices are listed in Indian Rupees (INR). Online payments are processed via Razorpay and subject to applicable payment gateway terms.',
          }),
        },
      ]);

      seedChecked = true;
    } catch (err) {
      console.error('Lazy demo catalog seed error:', err);
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}

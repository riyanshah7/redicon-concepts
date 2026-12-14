import { and, eq, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { categories, productAttributes, productImages, productSpecifications, products } from '../db/schema.ts';

export interface ParsedFinderCriteria {
  sport: string | null;
  equipmentType: string | null;
  isPortable: boolean | null;
  environment: 'indoor' | 'outdoor' | null;
  isHeavyDuty: boolean | null;
  skillLevel: string | null;
  maxPriceInr: number | null;
  keywords: string[];
  summaryPoints: string[];
}

const SPORT_SYNONYMS: Record<string, string[]> = {
  cricket: ['cricket', 'willow', 'bat', 'wickets', 'stumps', 'batting', 'bowling'],
  football: ['football', 'soccer', 'goalpost', 'goal post', 'futsal', 'shin guard'],
  basketball: ['basketball', 'hoop', 'backboard', 'rim', 'dunk'],
  badminton: ['badminton', 'shuttlecock', 'shuttle', 'racquet', 'racket'],
  volleyball: ['volleyball', 'volley'],
  athletics: ['athletics', 'track', 'hurdle', 'javelin', 'shot put', 'relay', 'sprint'],
  fitness: ['gym', 'fitness', 'dumbbell', 'kettlebell', 'barbell', 'weight', 'yoga', 'mat', 'strength'],
  flooring: ['flooring', 'turf', 'interlocking tile', 'court mat', 'rubber tile'],
  infrastructure: ['scoreboard', 'display', 'dugout', 'bleacher', 'floodlight', 'pole', 'infrastructure'],
  training: ['agility', 'cone', 'ladder', 'rebounder', 'training', 'speed'],
};

const EQUIPMENT_PATTERNS: Array<{ type: string; patterns: string[] }> = [
  { type: 'basketball_stand', patterns: ['basketball stand', 'basketball hoop', 'basketball system', 'hoop stand', 'stand'] },
  { type: 'football_goal', patterns: ['football goal', 'soccer goal', 'goalpost', 'goal post', 'goal net'] },
  { type: 'cricket_bat', patterns: ['cricket bat', 'willow bat', 'bat'] },
  { type: 'cricket_net', patterns: ['cricket net', 'practice net', 'cage net'] },
  { type: 'badminton_net', patterns: ['badminton net', 'badminton post', 'court net'] },
  { type: 'badminton_racket', patterns: ['badminton racket', 'badminton racquet', 'racket', 'racquet'] },
  { type: 'volleyball_net', patterns: ['volleyball net', 'volleyball post'] },
  { type: 'dumbbell', patterns: ['dumbbell', 'dumbbells', 'hex weight'] },
  { type: 'kettlebell', patterns: ['kettlebell', 'kettlebells'] },
  { type: 'flooring', patterns: ['flooring', 'rubber tile', 'mat', 'turf'] },
  { type: 'scoreboard', patterns: ['scoreboard', 'score board', 'display system', 'timer'] },
  { type: 'agility_kit', patterns: ['agility', 'cones', 'ladder', 'hurdle'] },
];

export function parseNaturalLanguageQuery(rawQuery: string): ParsedFinderCriteria {
  const q = rawQuery.toLowerCase().trim();
  const summaryPoints: string[] = [];

  let sport: string | null = null;
  for (const [sportKey, terms] of Object.entries(SPORT_SYNONYMS)) {
    if (terms.some((t) => q.includes(t))) {
      sport = sportKey;
      summaryPoints.push(`Sport: ${sportKey}`);
      break;
    }
  }

  let equipmentType: string | null = null;
  for (const entry of EQUIPMENT_PATTERNS) {
    if (entry.patterns.some((p) => q.includes(p))) {
      // Prevent generic "stand" from matching unless basketball/net context exists
      if (entry.type === 'basketball_stand' && !q.includes('basketball') && !q.includes('hoop')) {
        continue;
      }
      equipmentType = entry.type;
      summaryPoints.push(`Product Type: ${entry.type.replace(/_/g, ' ')}`);
      break;
    }
  }

  let isPortable: boolean | null = null;
  if (/\b(portable|wheeled|foldable|movable|mobile|freestanding|detachable)\b/.test(q)) {
    isPortable = true;
    summaryPoints.push('Requirement: Portable / Movable');
  } else if (/\b(fixed|in-ground|inground|permanent|wall mounted|wall-mounted)\b/.test(q)) {
    isPortable = false;
    summaryPoints.push('Requirement: Fixed / Permanent installation');
  }

  let environment: 'indoor' | 'outdoor' | null = null;
  if (/\b(outdoor|outdoors|garden|ground|field|weatherproof|all-weather)\b/.test(q)) {
    environment = 'outdoor';
    summaryPoints.push('Environment: Outdoor');
  } else if (/\b(indoor|indoors|hall|gymnasium|court room|studio)\b/.test(q)) {
    environment = 'indoor';
    summaryPoints.push('Environment: Indoor');
  }

  let isHeavyDuty: boolean | null = null;
  if (/\b(heavy duty|heavy-duty|commercial|academy|tournament|club|professional|match grade)\b/.test(q)) {
    isHeavyDuty = true;
    summaryPoints.push('Grade: Heavy-Duty / Commercial');
  }

  let skillLevel: string | null = null;
  if (/\b(beginner|starter|school|kids|junior|practice)\b/.test(q)) {
    skillLevel = 'beginner';
  } else if (/\b(pro|professional|tournament|match)\b/.test(q)) {
    skillLevel = 'professional';
  }

  let maxPriceInr: number | null = null;
  const priceMatch = q.match(/(?:under|below|less than|max|budget|within)\s*(?:rs\.?|inr|₹)?\s*(\d[\d,]*)/i);
  if (priceMatch) {
    const parsedPrice = Number(priceMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
      maxPriceInr = parsedPrice;
      summaryPoints.push(`Budget: <= ₹${parsedPrice.toLocaleString('en-IN')}`);
    }
  }

  const stopWords = new Set([
    'i', 'need', 'want', 'looking', 'for', 'a', 'an', 'the', 'suitable', 'with', 'and', 'or',
    'in', 'on', 'to', 'of', 'under', 'below', 'for', 'good', 'best', 'buy', 'show', 'me', 'equipment',
  ]);
  const keywords = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  return {
    sport,
    equipmentType,
    isPortable,
    environment,
    isHeavyDuty,
    skillLevel,
    maxPriceInr,
    keywords,
    summaryPoints,
  };
}

export async function runStrictProductFinder(rawQuery: string) {
  const criteria = parseNaturalLanguageQuery(rawQuery);

  // Strict rule: if the query doesn't identify at least a sport, equipment type, or concrete keyword, return empty
  if (!criteria.sport && !criteria.equipmentType && criteria.keywords.length === 0) {
    return {
      criteria,
      matches: [],
      message: "We couldn't find an exact match for your requirements. Please modify your description or contact our team for assistance.",
    };
  }

  const conditions = [eq(products.isActive, true)];

  if (criteria.sport) {
    conditions.push(eq(productAttributes.sport, criteria.sport));
  }
  if (criteria.equipmentType) {
    conditions.push(eq(productAttributes.equipmentType, criteria.equipmentType));
  }
  if (criteria.isPortable !== null) {
    conditions.push(eq(productAttributes.isPortable, criteria.isPortable));
  }
  if (criteria.environment) {
    conditions.push(
      or(
        eq(productAttributes.environment, criteria.environment),
        eq(productAttributes.environment, 'both'),
      )!,
    );
  }
  if (criteria.isHeavyDuty === true) {
    conditions.push(eq(productAttributes.isHeavyDuty, true));
  }
  if (criteria.maxPriceInr !== null) {
    conditions.push(
      lte(sql`COALESCE(${products.discountPriceInr}, ${products.priceInr})`, criteria.maxPriceInr),
    );
  }

  // If neither sport nor equipmentType was extracted, require at least one concrete keyword in title/description/attributes
  if (!criteria.sport && !criteria.equipmentType && criteria.keywords.length > 0) {
    const kwConditions = criteria.keywords.map((kw) =>
      or(
        sql`LOWER(${products.name}) LIKE ${'%' + kw + '%'}`,
        sql`LOWER(${products.shortDescription}) LIKE ${'%' + kw + '%'}`,
        sql`LOWER(${productAttributes.keywords}) LIKE ${'%' + kw + '%'}`,
      )!,
    );
    conditions.push(and(...kwConditions)!);
  }

  const rows = await db
    .select({
      product: products,
      attrs: productAttributes,
      categoryName: categories.name,
    })
    .from(products)
    .innerJoin(productAttributes, eq(productAttributes.productId, products.id))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(...conditions));

  if (rows.length === 0) {
    return {
      criteria,
      matches: [],
      message: "We couldn't find an exact match for your requirements. Please modify your description or contact our team for assistance.",
    };
  }

  const productIds = rows.map((r) => r.product.id);
  const imgs = await db
    .select()
    .from(productImages)
    .where(inArray(productImages.productId, productIds));
  const specs = await db
    .select()
    .from(productSpecifications)
    .where(inArray(productSpecifications.productId, productIds));

  const matches = rows.map((r) => {
    const reasons: string[] = [];
    if (criteria.sport && r.attrs.sport === criteria.sport) {
      reasons.push(`Matches sport: ${r.attrs.sport}`);
    }
    if (criteria.equipmentType && r.attrs.equipmentType === criteria.equipmentType) {
      reasons.push(`Exact type: ${r.attrs.equipmentType.replace(/_/g, ' ')}`);
    }
    if (criteria.isPortable === true && r.attrs.isPortable) {
      reasons.push('Confirmed portable / wheeled construction');
    } else if (criteria.isPortable === false && !r.attrs.isPortable) {
      reasons.push('Confirmed fixed installation');
    }
    if (criteria.environment) {
      reasons.push(`Suitable for ${r.attrs.environment === 'both' ? 'indoor & outdoor' : r.attrs.environment} use`);
    }
    if (criteria.isHeavyDuty) {
      reasons.push('Heavy-duty commercial specification');
    }
    if (criteria.maxPriceInr) {
      const effectivePrice = r.product.discountPriceInr ?? r.product.priceInr;
      reasons.push(`Within budget (₹${effectivePrice.toLocaleString('en-IN')})`);
    }

    const pImgs = imgs.filter((i) => i.productId === r.product.id);
    const primaryImg = pImgs.find((i) => i.isPrimary) || pImgs[0];
    const pSpecs = specs.filter((s) => s.productId === r.product.id).slice(0, 4);

    return {
      ...r.product,
      categoryName: r.categoryName || r.product.sport,
      primaryImage: primaryImg?.imageUrl || '',
      specifications: pSpecs,
      matchReasons: reasons,
    };
  });

  return {
    criteria,
    matches,
    message: null,
  };
}

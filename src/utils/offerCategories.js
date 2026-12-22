// One rule set for the collector, the filters and the reported sales.
export const OFFER_TYPES = { stores: 'Stores', food: 'Food', travel: 'Airlines & travel', style: 'Electronics & fashion' };

const CATEGORIES = [
  ['accessories', 'Phone accessories', 'style', /\b(?:back cover|flip cover|bumper case|case cover|phone case|tempered glass|screen (?:guard|protector)|lens (?:guard|glass|ring|protector)|lens \w+ (?:guard|protector)|camera (?:lens )?protector|charger|cable|pouch|(?:mobile|back|phone) skin|power ?bank|selfie stick)\b/i],
  ['electronics', 'Electronics', 'style', /\b(?:tv|smart ?phone|mobile|iphone|galaxy|laptop|macbook|tablet|ipad|headphones?|earbuds|earphones|speaker|soundbar|sound bar|smart ?watch|camera|refrigerator|washing machine|air conditioner|microwave|trimmer|microphone|monitor|printer|electronics?|gadgets?)\b/i],
  ['fashion', 'Fashion', 'style', /\b(?:sarees?|kurtas?|shirts?|t-shirts?|dress(?:es)?|jeans|jacket|hoodie|shoes?|sandals|sneakers|footwear|clothing|apparel|fashion|handbags?)\b/i],
  ['baby', 'Baby & toys', 'stores', /\b(?:diapers?|baby|toys?|kids|remote control)\b/i],
  ['grocery', 'Groceries', 'stores', /\b(?:grocer(?:y|ies)|ghee|rice|oil|tea|coffee (?:powder|beans)|snacks?|detergent|softener|laundry|dal|atta|spices)\b/i],
  ['home', 'Home', 'stores', /\b(?:mattress|quilt|comforter|bedsheets?|furniture|kitchen|cookware|mugs?|decor|christmas tree|curtains?|lamp)\b/i],
  ['health', 'Beauty & health', 'stores', /\b(?:beauty|cosmetics?|skin ?care|shampoo|perfume|body warmers?|heat patches|supplements?)\b/i],
];
export const OFFER_CATEGORIES = { ...Object.fromEntries(CATEGORIES.map(([id, label]) => [id, label])), other: 'Other' };

export function offerCategory(row, source) {
  if (source?.category) return source.category;
  const title = String(row?.title || '');
  return CATEGORIES.find(([, , , words]) => words.test(title))?.[0] || 'other';
}

export function offerType(row, source) {
  if (['airlines', 'airline_offer'].includes(row?.category)) return 'travel';
  const category = offerCategory(row, source);
  return CATEGORIES.find(([id]) => id === category)?.[2] || 'stores';
}

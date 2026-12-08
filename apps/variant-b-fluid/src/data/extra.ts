// Extra data for Variant B (never edit shared/).
import type { MemberId } from '@mock';

export const FUNCTION_ICON_COLORS = { fitness: '#B08D57', outdoor: '#C9A15B', diet: '#7A8B6F', alcohol: '#7B4B7A', read: '#2F6F73', photo: '#8A6A2E', water: '#3D8FD1' } as const;

export const onboardingFunctions = ['Engagement', 'Pre-marriage course', 'Banns', 'Madhuram Vaikkal', 'Holy Matrimony', 'Reception'];
export const budgetRanges = ['₹10 to 25L', '₹25 to 50L', '₹50L to 1Cr', '₹1Cr+'];
export const regRoutes = [
  { id: 'church', name: 'Church wedding, then civil registration', line: 'Marriage register signed at the parish, then registered with the local body.' },
  { id: 'sma', name: 'Special Marriage Act', line: 'Different faiths; public notice before registration.' },
  { id: 'other', name: 'Other', line: 'Personal law, civil union abroad, or something else.' },
  { id: 'unsure', name: 'Not sure yet', line: 'We will flag this as a decision for you.' },
];
export const prepAreas = ['Fitness', 'Skin', 'Hair', 'Mindfulness', 'Other'];

export const aiChips = ["What's left before the wedding Mass?", "Who hasn't RSVP'd for the reception?", 'Split remaining tasks fairly'];

export const permissionModules = ['Events', 'Tasks', 'Budget', 'Guests', 'Vendors', 'Documents', 'Shopping', 'Inspiration'];
export const defaultPermissions: Record<MemberId, Record<string, boolean>> = {
  thomas: Object.fromEntries(permissionModules.map(m => [m, true])),
  helena: Object.fromEntries(permissionModules.map(m => [m, true])),
  amma: { Events: true, Tasks: false, Budget: false, Guests: true, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
  jerin: { Events: true, Tasks: true, Budget: false, Guests: false, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
};
export const activityLog = [
  "Amma confirmed 12 guests on the bride's side",
  'Helena added a quote from Lumière Studio',
  'Jerin completed "Shortlist the brass band"',
  "Thomas changed Jerin's role to Helper (Reception)",
  'Helena shared the Church decor board',
  'Thomas logged ₹10,200 for November PT',
];

export const csvSample = `Name,Household,Headcount,Side,City
Rohan Mathew,Mathew,4,bride,Kochi
Sunitha Joseph,Joseph,2,groom,Thrissur
Ananya Rao,Rao,1,friends,Bengaluru
Mariamma Joseph,Joseph,3,bride,Alappuzha
Priya Nair,Nair,1,friends,Kochi`;

export const challengeTips = ['Water first, coffee second.', 'Photo in the same light every week.', 'Rest days still count: walk.'];
export const DIETS = ['Non-veg', 'Veg', 'Vegan', 'No beef', 'No pork'] as const;
export const GUEST_TAGS = ['VIP', 'Elder', 'Kids', 'Clergy', 'Helper'];
export const VENDOR_CATEGORIES = ['Church', 'Venue', 'Catering', 'Church decor', 'Photography', 'Music', 'Cake', 'Transport', 'Other'];
export const SHOP_LISTS = ['Outfits', 'Jewellery', 'Gifts', 'Church & ceremony', 'Return gifts'] as const;

/** Resize an uploaded image to ~1200px (JPEG) before it is stored in client state. */
export function fileToDataUrl(file: File, max = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error);
    fr.onload = () => {
      if (!file.type.startsWith('image/')) { resolve(String(fr.result)); return; }
      const img = new Image();
      img.onerror = () => resolve(String(fr.result));
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}

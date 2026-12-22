const DICT = {
  "Play":"משחק","Solve":"פתרון","Guide":"מדריך","Set up":"הגדרה","Learn":"לימוד",
  "Camera":"מצלמה","Solved":"פתורה","Scramble":"ערבוב","Reset":"איפוס","Recent turns":"מהלכים אחרונים",
  "Copy":"העתקה","Turn pad":"לוח סיבובים","Run a sequence":"הרצת רצף","Run":"הרצה",
  "Session Telemetry":"נתוני אימון","Controls and notation":"שליטה וסימונים",
  "Clockwise":"עם כיוון השעון","Counter '":"נגד כיוון השעון","Half turn 2":"חצי סיבוב",
  "Solve cube":"פתרון הקובייה","Solve this position":"פתור את המצב הזה","Blank":"ריק",
  "Random":"אקראי","Apply":"החל","Close":"סגירה","Cancel":"ביטול","Back":"חזרה",
  "Scan my cube":"סריקת הקובייה שלי","Scan again":"סריקה מחדש","Take this side":"צילום הצד הזה",
  "Starting the camera…":"מפעיל את המצלמה…","Solved. Nice work.":"הקובייה פתורה. עבודה טובה!",
  "Free play":"משחק חופשי","15s Inspection":"בדיקה של 15 שניות","Clear":"ניקוי",
  "Best PB":"שיא אישי","Avg TPS":"ממוצע מהירות","Preview 3D Confetti":"תצוגת קונפטי תלת־ממדית",
  "3D Studio Appearance":"מראה הסטודיו התלת־ממדי","Cube Finish":"גימור הקובייה",
  "Exploded View":"תצוגה מפורקת","Studio Theme":"ערכת נושא","System":"מערכת",
  "Light":"בהיר","Dark":"כהה","Recent turns":"מהלכים אחרונים","Whole cube":"כל הקובייה",
  "Drag a face":"גרור פאה","Drag background":"גרור את הרקע",
  "Turns that layer. Drag across the middle to turn a slice.":"מסובב את השכבה. גרירה דרך האמצע מסובבת שכבה פנימית.",
  "Orbits the camera; hold Shift to orbit from anywhere. Scroll or pinch to zoom.":"סיבוב המצלמה: החזק Shift כדי לסובב מכל מקום. גלול או צבוט כדי להגדיל ולהקטין.",
  "Undo":"ביטול פעולה","Redo":"ביצוע מחדש","Reset":"איפוס",
  "Copy a real cube: pick a colour, then click stickers on the 3D cube or on the map. Centres stay fixed, so hold your cube with the same centres facing you.":"העתקת קובייה אמיתית: בחר צבע ולחץ על המדבקות בקובייה התלת־ממדית או במפה. המרכזים קבועים, לכן החזק את הקובייה כשהמרכזים פונים לאותו כיוון.",
  "The step-by-step guide uses a 3×3 practice cube. Your other cube waits safely on Play and Solve.":"המדריך שלב אחר שלב משתמש בקוביית אימון 3×3. הקובייה האחרת שלך נשארת ללא שינוי במשחק ובפתרון.",
  "Load it to play":"טען למשחק","Or type a scramble":"או הקלד ערבוב","Load a pattern":"טען תבנית",
  "Build the cross in":"בנה את הצלב בצבע","White":"לבן","Yellow":"צהוב","Green":"ירוק","Blue":"כחול","Red":"אדום","Orange":"כתום",
  "Cube size": "גודל הקובייה",
  "Pocket cube": "קוביית כיס",
  "Classic cube": "קובייה קלאסית",
  "Revenge cube": "קוביית 4×4",
  "Free play": "משחק חופשי",
  "15s Inspection": "בדיקה של 15 שניות",
  "Undo": "ביטול פעולה",
  "Redo": "ביצוע מחדש",
  "Recent turns": "מהלכים אחרונים",
  "Turn pad": "לוח סיבובים",
  "Clockwise": "עם כיוון השעון",
  "Counter '": "נגד כיוון השעון",
  "Half turn 2": "חצי סיבוב",
  "Run a sequence": "הרצת רצף",
  "Run": "הרצה",
  "Session Telemetry": "נתוני אימון",
  "Best PB": "שיא אישי",
  "Avg TPS": "ממוצע מהירות",
  "Controls and notation": "שליטה וסימונים",
  "Drag a face": "גרור פאה",
  "Drag background": "גרור את הרקע",
  "Solve cube": "פתור קובייה",
  "Solve this position": "פתור את המצב הזה",
  "Blank": "ריק",
  "Apply": "החל",
  "Close": "סגירה",
  "Cancel": "ביטול",
  "Back": "חזרה",
  "Scan my cube": "סריקת הקובייה שלי",
  "Scan again": "סריקה מחדש",
  "Take this side": "צלם את הצד הזה",
  "Starting the camera…": "מפעיל את המצלמה…",
  "Solved. Nice work.": "הקובייה פתורה. כל הכבוד!",
  "Clear": "ניקוי",
  "Copy": "העתקה",
  "Random": "אקראי",
  "Light": "בהיר",
  "Dark": "כהה",
  "System": "מערכת",
  "Exploded View": "תצוגה מפורקת",
  "Studio Theme": "ערכת נושא",
  "3D Studio Appearance": "מראה הסטודיו התלת־ממדי",
  "Cube Finish": "גימור הקובייה",
  "Preview 3D Confetti": "תצוגת קונפטי תלת־ממדית",
  "Load it to play": "טען למשחק",
  "Or type a scramble": "או הקלד ערבוב",
  "Load a pattern": "טען תבנית",
  "White": "לבן",
  "Yellow": "צהוב",
  "Green": "ירוק",
  "Blue": "כחול",
  "Red": "אדום",
  "Orange": "כתום",
  "Build the cross in": "בנה את הצלב בצבע",
  "Revert to current cube": "חזור לקובייה הנוכחית",
  "Search by name or moves": "חיפוש לפי שם או מהלכים",
  "Paint colour": "צבע צביעה",
  "Solving method": "שיטת פתרון",
  "Tutorial method": "שיטת הדרכה",
  "Algorithm set": "קבוצת אלגוריתמים"
};
const ATTRS = ["title","aria-label","placeholder"];
export function initLanguage() {
  const root = document.documentElement;
  const btn = document.getElementById("langToggle");
  if (!btn) return;
  let lang = "he", internal = false;
  const originals = new WeakMap();
  const attrOriginals = new WeakMap();
  try { lang = localStorage.getItem("cubestudio.language") || "he"; } catch {}
  const translate = value => {
    const key = String(value ?? "").trim();
    return DICT[key] ?? value;
  };
  const visit = node => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!originals.has(node)) originals.set(node, node.nodeValue);
      const raw = originals.get(node);
      node.nodeValue = lang === "he" ? translate(raw) : raw;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    for (const attr of ATTRS) {
      if (!node.hasAttribute(attr)) continue;
      let saved = attrOriginals.get(node);
      if (!saved) { saved = {}; attrOriginals.set(node, saved); }
      if (!(attr in saved)) saved[attr] = node.getAttribute(attr);
      node.setAttribute(attr, lang === "he" ? translate(saved[attr]) : saved[attr]);
    }
    for (const child of node.childNodes) visit(child);
  };
  const apply = () => {
    internal = true;
    root.lang = lang === "he" ? "he" : "en";
    root.dir = lang === "he" ? "rtl" : "ltr";
    document.body.dataset.language = lang;
    btn.textContent = lang === "he" ? "English" : "עברית";
    btn.setAttribute("aria-label", lang === "he" ? "Switch to English" : "מעבר לעברית");
    visit(document.body);
    try { localStorage.setItem("cubestudio.language", lang); } catch {}
    observer.takeRecords();
    internal = false;
  };
  const observer = new MutationObserver(records => {
    if (internal) return;
    internal = true;
    for (const record of records) {
      if (record.type === "childList") record.addedNodes.forEach(visit);
      if (record.type === "characterData" && record.target.nodeType === Node.TEXT_NODE) {
        originals.set(record.target, record.target.nodeValue);
        record.target.nodeValue = lang === "he" ? translate(record.target.nodeValue) : record.target.nodeValue;
      }
      if (record.type === "attributes") {
        const node = record.target, attr = record.attributeName;
        if (ATTRS.includes(attr)) {
          let saved = attrOriginals.get(node);
          if (!saved) { saved = {}; attrOriginals.set(node, saved); }
          saved[attr] = node.getAttribute(attr);
          if (lang === "he") node.setAttribute(attr, translate(saved[attr]));
        }
      }
    }
    observer.takeRecords();
    internal = false;
  });
  btn.addEventListener("click", () => { lang = lang === "he" ? "en" : "he"; apply(); });
  apply();
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

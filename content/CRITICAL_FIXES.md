# ✅ KRITIEKE FIXES - Editor & Data

## 🚨 Wat Was Het Probleem?

### **1. Editor Menu Niet Verborgen** ❌
**Probleem:** Editor menu item was zichtbaar zonder login  
**Oorzaak:** `setEditorVisible(false)` werd niet standaard aangeroepen

### **2. Save Werkte Niet** ❌
**Probleem:** Data werd niet correct opgeslagen  
**Oorzaken:**
- HTML werd niet correct uit GrapesJS iframe gehaald
- POST gebruikte `content` field in plaats van `html`
- Geen debug logging

### **3. Data Werd Niet Geladen** ❌
**Probleem:** Opgeslagen content verscheen niet in editor  
**Oorzaak:** `/api/load` werd nooit aangeroepen bij init

---

## ✅ FIXES TOEGEPAST

### **Fix 1: Editor Menu Standaard Verborgen**

**Bestand:** `/js/main.js`  
**Functie:** `checkLoginStatus()`

**Wijziging:**
```javascript
function checkLoginStatus() {
    // BELANGRIJK: Editor moet standaard verborgen zijn
    setEditorVisible(false);  // ← TOEGEVOEGD
    
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    
    if (isLoggedIn) {
        setEditorVisible(true);  // Alleen tonen als ingelogd
    }
}
```

**Resultaat:** ✅ Editor menu is nu verborgen totdat je inlogt

---

### **Fix 2: HTML Correct Uit GrapesJS Halen**

**Bestand:** `/js/editor/editor.js`  
**Functie:** `getEditorContent()`

**Oude code:**
```javascript
return editorInstance.getHtml();
```

**Nieuwe code:**
```javascript
// Haal HTML direct uit GrapesJS iframe (zoals oude code)
const iframe = document.querySelector('.gjs-frame');
if (iframe && iframe.contentDocument) {
    const html = iframe.contentDocument.body.innerHTML;
    return html;
}
// Fallback
return editorInstance.getHtml();
```

**Waarom:** GrapesJS iframe bevat de echte HTML die gebruiker ziet

**Resultaat:** ✅ Correcte HTML wordt opgehaald bij save

---

### **Fix 3: Save Met Juiste Field Name**

**Bestand:** `/js/core/api.js`  
**Functie:** `savePageContent()`

**Oude code:**
```javascript
body: JSON.stringify({
    page: pageName,
    content: content  // ❌ FOUT
})
```

**Nieuwe code:**
```javascript
body: JSON.stringify({
    page: pageName,
    html: content  // ✅ CORRECT (zoals oude code)
})
```

**Waarom:** Server verwacht `html` field, niet `content`

**Resultaat:** ✅ Server accepteert nu de save request

---

### **Fix 4: Data Laden Bij Init**

**Bestand:** `/js/core/api.js`  
**Nieuwe functie:** `loadAllPageData()`

```javascript
export async function loadAllPageData() {
    const response = await fetch('/api/load');
    const data = await response.json();
    
    // Zet data in window.pageContent (zoals oude code)
    window.pageContent = data || {};
    
    return data;
}
```

**Bestand:** `/js/main.js`  
**In:** `main()` functie

```javascript
// 2. Load all page data from server (BELANGRIJK!)
await loadAllPageData();
```

**Waarom:** Data moet geladen worden voordat editor start

**Resultaat:** ✅ Alle opgeslagen content wordt geladen bij page load

---

### **Fix 5: Content Uit Cache Gebruiken**

**Bestand:** `/js/core/api.js`  
**Functie:** `loadPageContent()`

**Nieuwe logica:**
```javascript
// 1. Check window.pageContent (van /api/load)
if (window.pageContent && window.pageContent[pageName]) {
    return window.pageContent[pageName];
}

// 2. Check localStorage (backup)
const cached = localStorage.getItem(`page_${pageName}`);
if (cached) {
    return cached;
}

// 3. Return empty
return '';
```

**Resultaat:** ✅ Content wordt correct geladen in editor

---

## 📁 Aangepaste Bestanden

### **1. `/js/main.js`**
- ✅ `checkLoginStatus()` - Editor standaard verborgen
- ✅ `main()` - Roept `loadAllPageData()` aan
- ✅ Import toegevoegd: `loadAllPageData`

### **2. `/js/core/api.js`**
- ✅ `loadAllPageData()` - NIEUWE functie
- ✅ `loadPageContent()` - Gebruikt window.pageContent cache
- ✅ `savePageContent()` - Gebruikt `html` field + debug logging

### **3. `/js/editor/editor.js`**
- ✅ `getEditorContent()` - Haalt HTML uit iframe

---

## 🧪 Hoe Te Testen

### **Test 1: Editor Verborgen Zonder Login**
```
1. Open http://localhost:3000
2. Check menu
3. ✅ Editor menu item NIET zichtbaar
4. Probeer #editor in URL
5. ✅ Redirect naar #home
```

### **Test 2: Editor Zichtbaar Na Login**
```
1. Druk ` (backtick)
2. Type: login redubbledd [VERWIJDERD]
3. ✅ Editor menu item verschijnt
4. Klik Editor
5. ✅ Editor laadt
```

### **Test 3: Data Laden**
```
1. Start server
2. Open browser
3. Check console
4. ✅ Zie: "📥 Loading all page data from server..."
5. ✅ Zie: "✅ Loaded X pages from server"
6. ✅ Zie: "Loaded page data: [...]"
```

### **Test 4: Save Werkt**
```
1. Login
2. Ga naar Editor
3. Bewerk content
4. Klik "Save Content"
5. Check console:
   ✅ "🖱️ Save button clicked!"
   ✅ "💾 Starting save for page: home"
   ✅ "📝 Got HTML from iframe: X chars"
   ✅ "SAVING RAW HTML: ..."
   ✅ "✅ Save successful"
   ✅ "DONE SAVE"
6. Check Network tab:
   ✅ POST naar /api/save
   ✅ Payload bevat: { page: "home", html: "..." }
```

### **Test 5: Content Blijft Behouden**
```
1. Bewerk content in editor
2. Save
3. Refresh pagina (F5)
4. Login
5. Ga naar Editor
6. ✅ Content is nog steeds aanwezig
```

---

## 📊 Console Output

### **Bij Init:**
```
[INFO] === Application Starting ===
[INFO] Initializing application...
[INFO] Application initialized
[INFO] 📥 Loading all page data from server...
[INFO] ✅ Loaded 5 pages from server
Loaded page data: ["home", "projects", "websites", ...]
[INFO] 🔒 User not logged in - Editor hidden
[INFO] Editor menu hidden
[INFO] === Application Ready ===
```

### **Bij Save:**
```
[INFO] 🖱️ Save button clicked!
[INFO] 💾 Starting save for page: home
[INFO] 📝 Got HTML from iframe: 1234 chars
[INFO] 💾 Saving content for: home
[INFO] Content length: 1234 characters
SAVING RAW HTML: <div>...</div>...
[INFO] ✅ Save successful for: home
DONE SAVE
[INFO] ✅ Page saved successfully!
```

---

## 🔧 Technische Details

### **Data Flow:**

#### **Bij Init:**
```
1. main() start
2. loadAllPageData()
   ↓
3. fetch('/api/load')
   ↓
4. window.pageContent = data
   ↓
5. Editor kan data gebruiken
```

#### **Bij Save:**
```
1. Click "Save Content"
   ↓
2. handleSave() in toolbar.js
   ↓
3. getEditorContent() in editor.js
   → Haalt HTML uit .gjs-frame iframe
   ↓
4. savePageContent() in api.js
   → POST /api/save met { page, html }
   ↓
5. Server slaat op in data.json
   ↓
6. localStorage backup
```

#### **Bij Load:**
```
1. Editor init
   ↓
2. loadEditorContent(pageName)
   ↓
3. loadPageContent(pageName)
   → Check window.pageContent
   → Check localStorage
   ↓
4. setComponents(content)
```

---

## ⚠️ BELANGRIJK

### **Editor Verbergen:**
- Editor menu MOET standaard verborgen zijn
- Alleen tonen na succesvolle login
- `setEditorVisible(false)` wordt nu ALTIJD eerst aangeroepen

### **Save Format:**
- Server verwacht `html` field, NIET `content`
- HTML moet uit iframe komen, niet van `getHtml()`
- Debug logging is essentieel

### **Data Loading:**
- `/api/load` MOET aangeroepen worden bij init
- Data gaat in `window.pageContent`
- Editor gebruikt deze data

### **Testing:**
- Test ALTIJD zonder login eerst
- Test save met Network tab open
- Check console voor errors

---

## 📝 Server Endpoints

### **POST /api/save**
```javascript
{
    "page": "home",
    "html": "<div>...</div>"  // ← html, niet content!
}
```

### **GET /api/load**
```javascript
{
    "home": "<div>...</div>",
    "projects": "<div>...</div>",
    ...
}
```

---

## ✅ Checklist

### **Editor Verbergen:**
- [x] `setEditorVisible(false)` bij init
- [x] Alleen tonen na login
- [x] Hashchange protection
- [x] Redirect naar home

### **Save Functionaliteit:**
- [x] HTML uit iframe halen
- [x] POST met `html` field
- [x] Debug logging
- [x] localStorage backup
- [x] Network request zichtbaar

### **Data Loading:**
- [x] `loadAllPageData()` bij init
- [x] `window.pageContent` gevuld
- [x] Editor gebruikt cache
- [x] localStorage fallback

---

**Status:** ✅ **ALLE KRITIEKE FIXES TOEGEPAST**  
**Datum:** 17 april 2026  
**Bestanden aangepast:** 3  
**Functies toegevoegd:** 1 (`loadAllPageData`)  
**Functies gefixt:** 3 (`checkLoginStatus`, `getEditorContent`, `savePageContent`)

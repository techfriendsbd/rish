(() => {
  // Administrative groupings from https://bangladesh.gov.bd/views/district-list
  const divisions = [
    { en: "Barishal", bn: "বরিশাল", districts: [
      ["Barguna", "বরগুনা"], ["Barishal", "বরিশাল"], ["Bhola", "ভোলা"],
      ["Jhalakathi", "ঝালকাঠি"], ["Patuakhali", "পটুয়াখালী"], ["Pirojpur", "পিরোজপুর"],
    ] },
    { en: "Chattogram", bn: "চট্টগ্রাম", districts: [
      ["Bandarban", "বান্দরবান"], ["Brahmanbaria", "ব্রাহ্মণবাড়িয়া"], ["Chandpur", "চাঁদপুর"],
      ["Chattogram", "চট্টগ্রাম"], ["Cumilla", "কুমিল্লা"], ["Cox’s Bazar", "কক্সবাজার"],
      ["Feni", "ফেনী"], ["Khagrachhari", "খাগড়াছড়ি"], ["Lakshmipur", "লক্ষ্মীপুর"],
      ["Noakhali", "নোয়াখালী"], ["Rangamati", "রাঙ্গামাটি"],
    ] },
    { en: "Dhaka", bn: "ঢাকা", districts: [
      ["Dhaka", "ঢাকা"], ["Faridpur", "ফরিদপুর"], ["Gazipur", "গাজীপুর"],
      ["Gopalganj", "গোপালগঞ্জ"], ["Kishoreganj", "কিশোরগঞ্জ"], ["Madaripur", "মাদারীপুর"],
      ["Manikganj", "মানিকগঞ্জ"], ["Munshiganj", "মুন্সীগঞ্জ"], ["Narayanganj", "নারায়ণগঞ্জ"],
      ["Narsingdi", "নরসিংদী"], ["Rajbari", "রাজবাড়ী"], ["Shariatpur", "শরীয়তপুর"],
      ["Tangail", "টাঙ্গাইল"],
    ] },
    { en: "Khulna", bn: "খুলনা", districts: [
      ["Bagerhat", "বাগেরহাট"], ["Chuadanga", "চুয়াডাঙ্গা"], ["Jashore", "যশোর"],
      ["Jhenaidah", "ঝিনাইদহ"], ["Khulna", "খুলনা"], ["Kushtia", "কুষ্টিয়া"],
      ["Magura", "মাগুরা"], ["Meherpur", "মেহেরপুর"], ["Narail", "নড়াইল"],
      ["Satkhira", "সাতক্ষীরা"],
    ] },
    { en: "Mymensingh", bn: "ময়মনসিংহ", districts: [
      ["Jamalpur", "জামালপুর"], ["Mymensingh", "ময়মনসিংহ"],
      ["Netrokona", "নেত্রকোণা"], ["Sherpur", "শেরপুর"],
    ] },
    { en: "Rajshahi", bn: "রাজশাহী", districts: [
      ["Bogura", "বগুড়া"], ["Chapai Nawabganj", "চাঁপাইনবাবগঞ্জ"], ["Joypurhat", "জয়পুরহাট"],
      ["Naogaon", "নওগাঁ"], ["Natore", "নাটোর"], ["Pabna", "পাবনা"],
      ["Rajshahi", "রাজশাহী"], ["Sirajganj", "সিরাজগঞ্জ"],
    ] },
    { en: "Rangpur", bn: "রংপুর", districts: [
      ["Dinajpur", "দিনাজপুর"], ["Gaibandha", "গাইবান্ধা"], ["Kurigram", "কুড়িগ্রাম"],
      ["Lalmonirhat", "লালমনিরহাট"], ["Nilphamari", "নীলফামারী"], ["Panchagarh", "পঞ্চগড়"],
      ["Rangpur", "রংপুর"], ["Thakurgaon", "ঠাকুরগাঁও"],
    ] },
    { en: "Sylhet", bn: "সিলেট", districts: [
      ["Habiganj", "হবিগঞ্জ"], ["Moulvibazar", "মৌলভীবাজার"],
      ["Sunamganj", "সুনামগঞ্জ"], ["Sylhet", "সিলেট"],
    ] },
  ];

  const districts = new Map(divisions.flatMap(division =>
    division.districts.map(([en, bn]) => [en, { en, bn, division }]),
  ));

  // These illustrative rates represent one parcel dispatched from Dhaka.
  const sampleRates = {
    dhaka: { fee: 60, days: [1, 2], cashOnDelivery: true },
    standard: { fee: 120, days: [2, 4], cashOnDelivery: true },
    extended: { fee: 150, days: [4, 7], cashOnDelivery: false },
  };
  const extendedDistricts = new Set(["Bandarban", "Khagrachhari", "Rangamati"]);

  function sampleRateFor(district) {
    if (district === "Dhaka") return sampleRates.dhaka;
    if (extendedDistricts.has(district)) return sampleRates.extended;
    return sampleRates.standard;
  }

  const copy = {
    en: {
      title: "Check delivery",
      intro: "Choose your district to see how long delivery might take, what it could cost, and whether you can pay at the door.",
      division: "Division",
      district: "District",
      chooseDivision: "Select division",
      chooseDistrict: "Select district",
      divisionFirst: "Select a division first",
      submit: "Check estimate",
      estimate: "Delivery estimate",
      divisionName: name => `${name} Division`,
      fee: "Delivery fee",
      time: "Estimated arrival",
      days: range => `${range} business days`,
      payment: "Cash on delivery",
      available: "Available",
      unavailable: "Unavailable",
      note: "Sample rates and availability for a parcel sent from Dhaka.",
    },
    bn: {
      title: "ডেলিভারি যাচাই করুন",
      intro: "ডেলিভারির সম্ভাব্য সময় ও খরচ এবং পণ্য হাতে পেয়ে মূল্য পরিশোধের সুবিধা জানতে আপনার জেলা বেছে নিন।",
      division: "বিভাগ",
      district: "জেলা",
      chooseDivision: "বিভাগ বেছে নিন",
      chooseDistrict: "জেলা বেছে নিন",
      divisionFirst: "আগে বিভাগ বেছে নিন",
      submit: "হিসাব দেখুন",
      estimate: "ডেলিভারির আনুমানিক হিসাব",
      divisionName: name => `${name} বিভাগ`,
      fee: "ডেলিভারি খরচ",
      time: "পৌঁছানোর সম্ভাব্য সময়",
      days: range => `${range} কার্যদিবস`,
      payment: "ক্যাশ অন ডেলিভারি",
      available: "চালু আছে",
      unavailable: "চালু নেই",
      note: "ঢাকা থেকে পাঠানো একটি পার্সেলের জন্য নমুনা খরচ ও শর্ত।",
    },
  };

  const form = document.getElementById("delivery-form");
  const divisionSelect = document.getElementById("division");
  const districtSelect = document.getElementById("district");
  const languageButton = document.getElementById("language");
  const announcement = document.getElementById("announcement");
  const estimatePanel = document.querySelector(".estimate");
  const destination = document.getElementById("destination");
  const destinationDivision = document.getElementById("destination-division");
  const fee = document.getElementById("fee");
  const arrival = document.getElementById("arrival");
  const availability = document.getElementById("availability");
  const storageKey = "rish-delivery-preferences";

  function loadPreferences() {
    try {
      return JSON.parse(localStorage.getItem(storageKey)) ?? {};
    } catch {
      return {};
    }
  }

  const preferences = loadPreferences();
  let language = preferences.language === "bn" ? "bn" : "en";
  let savedDistrict = districts.get(preferences.district);

  function savePreferences() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ language, district: savedDistrict?.en }));
    } catch {
      // The current page still works when the browser blocks storage.
    }
  }

  function setOptions(select, names, placeholder, value) {
    const collator = new Intl.Collator(language);
    const options = names
      .sort((a, b) => collator.compare(a[1], b[1]))
      .map(([id, label]) => new Option(label, id));
    select.replaceChildren(new Option(placeholder, ""), ...options);
    select.value = value || "";
  }

  function renderDistricts(districtId = "") {
    const division = divisions.find(({ en }) => en === divisionSelect.value);
    const names = division?.districts.map(([en, bn]) => [en, language === "bn" ? bn : en]) ?? [];
    const text = copy[language];
    districtSelect.disabled = !division;
    setOptions(districtSelect, names, division ? text.chooseDistrict : text.divisionFirst, districtId);
  }

  function renderEstimate(district, announce = false) {
    const text = copy[language];
    const rate = sampleRateFor(district.en);
    const number = new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en-BD");
    const range = rate.days.map(day => number.format(day)).join("–");
    destination.textContent = district[language];
    destinationDivision.textContent = text.divisionName(district.division[language]);
    fee.textContent = `৳${number.format(rate.fee)}`;
    arrival.textContent = text.days(range);
    availability.textContent = rate.cashOnDelivery ? text.available : text.unavailable;
    availability.dataset.available = String(rate.cashOnDelivery);

    if (announce) {
      announcement.textContent = `${text.estimate}, ${destination.textContent}. ${text.fee} ${fee.textContent}. ${text.time} ${arrival.textContent}. ${text.payment} ${availability.textContent}. ${text.note}`;
    }
  }

  function renderLanguage(divisionId, districtId) {
    const text = copy[language];
    document.documentElement.lang = language;
    document.title = `${text.title} | Rish`;
    languageButton.lang = language === "bn" ? "en" : "bn";
    languageButton.textContent = language === "bn" ? "English" : "বাংলা";
    document.querySelectorAll("[data-copy]").forEach(element => {
      element.textContent = text[element.dataset.copy];
    });

    const names = divisions.map(division => [division.en, division[language]]);
    setOptions(divisionSelect, names, text.chooseDivision, divisionId);
    renderDistricts(districtId);
    renderEstimate(savedDistrict ?? districts.get("Dhaka"));
  }

  divisionSelect.addEventListener("change", () => renderDistricts());

  form.addEventListener("submit", event => {
    event.preventDefault();
    const district = districts.get(districtSelect.value);
    if (!district || district.division.en !== divisionSelect.value) return;

    savedDistrict = district;
    savePreferences();
    renderEstimate(district, true);
    estimatePanel.classList.add("is-updated");
    estimatePanel.scrollIntoView({ block: "nearest" });
  });

  destination.addEventListener("animationend", () => estimatePanel.classList.remove("is-updated"));

  languageButton.addEventListener("click", () => {
    language = language === "bn" ? "en" : "bn";
    savePreferences();
    announcement.textContent = "";
    renderLanguage(divisionSelect.value, districtSelect.value);
  });

  renderLanguage(savedDistrict?.division.en, savedDistrict?.en);
  form.hidden = false;
  languageButton.hidden = false;
})();

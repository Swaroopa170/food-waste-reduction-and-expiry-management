const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { GoogleGenAI } = require("@google/genai");
const { createClient } = require("@supabase/supabase-js");

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json({ limit: "10mb" }));

const requiredEnv = [
  "SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
  "GEMINI_API_KEY"
];

const missingEnv = requiredEnv.filter((name) => {
  return !process.env[name] || !process.env[name].trim();
});

if (missingEnv.length) {
  console.error("Missing environment variables:", missingEnv.join(", "));
  process.exit(1);
}

const supabaseUrl = process.env.SUPABASE_URL.trim().replace(/\/+$/, "");
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY.trim();

if (!/^https:\/\/[a-zA-Z0-9-]+\.supabase\.co$/i.test(supabaseUrl)) {
  console.error(
    "Invalid SUPABASE_URL. Use the Project URL only, e.g. https://your-project-id.supabase.co"
  );
  process.exit(1);
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY.trim()
});

// IMPORTANT: This privileged key must stay in backend/.env.
// Never put it in HTML, browser JavaScript, GitHub, or screenshots.
const supabase = createClient(supabaseUrl, supabaseSecretKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false
  }
});

const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();

function normalizeDate(value) {
  if (!value) return null;

  const input = String(value).trim();
  if (!input) return null;

  // Already ISO: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;

  // DD/MM/YYYY or DD-MM-YYYY
  const match = input.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }

    return [
      String(year).padStart(4, "0"),
      String(month).padStart(2, "0"),
      String(day).padStart(2, "0")
    ].join("-");
  }

  return null;
}

function cleanText(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function buildAnalysisPrompt(product) {
  return `
You are an AI food ingredient and nutrition analysis assistant.

Analyze the food product using the supplied ingredient and
nutrition information.

Return exactly FIVE sections in valid JSON.

1. ingredient_information:
Explain every available ingredient in simple English.

2. benefits:
MANDATORY SECTION.
Identify at least 2 realistic potential nutritional benefits
based on the actual ingredients and nutrition information.
Explain how the ingredients may contribute to energy or nutrition.
Do not invent vitamins, minerals or nutrients.

3. disadvantages:
MANDATORY SECTION.
Identify at least 2 possible disadvantages based on the actual
ingredients and nutrition information.
Consider:
- Oil and fat content.
- Salt and sodium content.
- Added sugar content.
- High carbohydrate content, if supported by the label.
Explain possible dietary limitations.
Do not make unsupported medical claims.
Do not simply say information is unavailable.

4. potential_concerns:
Mention relevant allergens, dietary considerations and
limitations in the available information.

5. overall_assessment:
Give a balanced summary of the food product.
Remind users to verify the printed expiry date and package condition.

IMPORTANT:
- Never leave any section empty.
- Never write "Not provided on label" as the entire benefits
  or disadvantages section.
- Use simple English.
- Clearly distinguish possible effects from confirmed facts.
- Do not invent nutritional values.
- If evidence is insufficient, explain the limitation and
  provide only reasonable general observations.

PRODUCT DETAILS:

Product Name: ${product.product_name || "Unknown"}
Manufacturing Date: ${product.manufacturing_date || "Not provided"}
Expiry Date: ${product.expiry_date || "Not provided"}
Ingredients: ${product.ingredients || "Not provided"}
Nutrition: ${product.nutrition || "Not provided"}

Return only this JSON structure:

{
  "ingredient_information": "...",
  "benefits": "...",
  "disadvantages": "...",
  "potential_concerns": "...",
  "overall_assessment": "..."
}
`;
}

function parseAnalysis(text) {
  const raw = String(text || "").trim();
  const withoutFences = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  const parsed = JSON.parse(withoutFences);

  const keys = [
    "ingredient_information",
    "benefits",
    "disadvantages",
    "potential_concerns",
    "overall_assessment"
  ];

  const result = {};
  for (const key of keys) {
    result[key] = cleanText(parsed[key]) || "Not provided by the AI analysis.";
  }
  return result;
}

function sectionsToText(sections) {
  return [
    `Ingredient Information:\n${sections.ingredient_information}`,
    `Potential Benefits:\n${sections.benefits}`,
    `Disadvantages:\n${sections.disadvantages}`,
    `Potential Concerns:\n${sections.potential_concerns}`,
    `Overall Assessment:\n${sections.overall_assessment}`
  ].join("\n\n");
}

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Food Health Scanner backend running",
    port: PORT
  });
});

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    supabaseConfigured: Boolean(supabase),
    geminiConfigured: Boolean(ai)
  });
});

app.post("/api/analyze-save", async (req, res) => {
  try {
    const body = req.body || {};

    const product = {
      product_name: cleanText(body.product_name || body.productName),
      manufacturing_date: normalizeDate(
        body.manufacturing_date || body.manufacturingDate
      ),
      expiry_date: normalizeDate(body.expiry_date || body.expiryDate),
      ingredients: cleanText(body.ingredients),
      nutrition: cleanText(body.nutrition)
    };

    if (
      !product.product_name &&
      !product.ingredients &&
      !product.nutrition
    ) {
      return res.status(400).json({
        success: false,
        message: "Please scan a food label or enter product information."
      });
    }

    const aiResponse = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: buildAnalysisPrompt(product),
      config: {
        responseMimeType: "application/json"
      }
    });

    const sections = parseAnalysis(aiResponse.text);

    const row = {
      product_name: product.product_name || "Unknown product",
      manufacturing_date: product.manufacturing_date,
      expiry_date: product.expiry_date,
      ingredients: product.ingredients || null,
      nutrition: product.nutrition || null,
      ingredient_information: sections.ingredient_information,
      benefits: sections.benefits,
      disadvantages: sections.disadvantages,
      potential_harmful_effects: sections.potential_concerns,
      health_assessment: sections.overall_assessment
    };

    const { data, error } = await supabase
      .from("food_scans")
      .insert(row)
      .select("id")
      .single();

    if (error) {
      console.error("Supabase insert error:", error.message);
      return res.status(500).json({
        success: false,
        message: "AI analysis completed, but saving to Supabase failed.",
        detail: error.message,
        analysis_sections: sections,
        analysis: sectionsToText(sections)
      });
    }

    return res.json({
      success: true,
      saved: true,
      scan_id: data.id,
      analysis_sections: sections,
      analysis: sectionsToText(sections)
    });
  } catch (error) {
    console.error("Analyze/save error:", error.message || error);
    return res.status(500).json({
      success: false,
      message: "Food analysis request failed.",
      detail: error.message || "Unknown server error"
    });
  }
});

app.get("/api/saved-scans", async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from("food_scans")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("Supabase fetch error:", error.message);
      return res.status(500).json({
        success: false,
        message: "Could not load saved scans.",
        detail: error.message
      });
    }

    return res.json({ success: true, scans: data || [] });
  } catch (error) {
    console.error("Saved scans error:", error.message || error);
    return res.status(500).json({
      success: false,
      message: "Could not load saved scans.",
      detail: error.message || "Unknown server error"
    });
  }
});

app.listen(PORT, () => {
  console.log(`Food Health Scanner backend running at http://localhost:${PORT}`);
  console.log("Supabase URL loaded:", supabaseUrl);
  console.log("Supabase secret key loaded:", Boolean(supabaseSecretKey));
  console.log("Gemini API key loaded:", Boolean(process.env.GEMINI_API_KEY));
  console.log("Gemini model:", GEMINI_MODEL);
});
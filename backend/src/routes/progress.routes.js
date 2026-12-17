// routes/progress.routes.js
import { Router } from "express";
import { buyHouseItem, churn, drinkGlass, feed, getHouse, saveHouseLayout, stokeFire } from "../controllers/house.controller.js";
import { buyWardrobeItem, getPenguin, setPenguinLook } from "../controllers/penguin.controller.js";
import { authenticateToken, optionalAuth } from "../middleware/auth.js";
import {
  publicQuizLimiter,
  phraseRepeatLimiter,
  vocabCompleteLimiter,
  vocabLookupLimiter,
  vocabBookmarkLimiter,
  quizCompleteLimiter,
  migrateGuestLimiter,
} from "../middleware/rateLimit.js";
import {
  getProgress,
  completeLevel,
  getOverview,
  getStoryProgress,
  syncListeningTime,
  getAchievements,
  getLearnedWords,
  getVocabBookmarks,
  setVocabBookmark,
  lookupVocab,
  completeVocabQuiz,
  migrateGuestProgress,
  getWallet,
  recordPhraseRepeat,
  getRoom,
  getPlayerRoom,
  purchaseItem,
  equipItem,
  toggleRoomLights,
  updateRoomPlacement,
  getQuiz,
  checkQuizAnswer,
  getCharacter,
  purchaseCharacterItem,
  equipCharacterItem,
  setSkinTone,
  setCharacterLook,
} from "../controllers/progress.controller.js";
import { getVocabReview, submitVocabReview } from "../controllers/vocabReview.controller.js";
import { getGapFill } from "../controllers/gapFill.controller.js";
import {
  getSchool,
  getPlayerSchool,
  getSchoolCatalog,
  buyRoom,
  paySchoolPayroll,
  setSchoolLook,
  buyExteriorStyle,
  setSchoolName,
} from "../controllers/school.controller.js";

const router = Router();

// Open to guests, but NOT anonymous. Guests take quizzes before ever signing
// up and these never expose the answer key (see controller comments), so they
// stay outside authenticateToken — but they serve per-part content for any
// story, which makes them the back door around the paywall on
// GET /api/stories/:difficulty/:storyId. optionalAuth identifies the caller
// when a token is present so the controller can refuse a locked part.
router.get("/progress/quiz/:difficulty/:storyId/:partNumber",              optionalAuth, publicQuizLimiter, getQuiz);
router.post("/progress/quiz/:difficulty/:storyId/:partNumber/check-answer", optionalAuth, publicQuizLimiter, checkQuizAnswer);

router.get("/progress/overview",                   authenticateToken, getOverview);
router.get("/progress/story/:difficulty/:storyId", authenticateToken, getStoryProgress);
router.get("/progress/achievements",               authenticateToken, getAchievements);
router.get("/progress/vocab-learned",              authenticateToken, getLearnedWords);
router.get("/progress/vocab-bookmarks",            authenticateToken, getVocabBookmarks);
router.put("/progress/vocab-bookmarks",            authenticateToken, vocabBookmarkLimiter, setVocabBookmark);
// Public: a guest's копилка lives in their browser and is looked up from there.
router.post("/progress/vocab-lookup",              optionalAuth, vocabLookupLimiter, lookupVocab);
// Limiters sit AFTER authenticateToken so they can key by user id — see the
// byUser note in middleware/rateLimit.js.
router.post("/progress/vocab-complete",            authenticateToken, vocabCompleteLimiter, completeVocabQuiz);
// Spaced repetition of the копилка (controllers/vocabReview.controller.js).
router.get("/progress/vocab-review",               authenticateToken, getVocabReview);
router.post("/progress/vocab-review",              authenticateToken, vocabCompleteLimiter, submitVocabReview);
// Gap-fill of a passed part (controllers/gapFill.controller.js).
router.get("/progress/gap-fill/:difficulty/:storyId/:partNumber", authenticateToken, getGapFill);
router.post("/progress/complete",                  authenticateToken, quizCompleteLimiter, completeLevel);
router.post("/progress/migrate-guest",             authenticateToken, migrateGuestLimiter, migrateGuestProgress);
router.patch("/progress/listening-time",           authenticateToken, syncListeningTime);
router.get("/progress/wallet",                     authenticateToken, getWallet);
router.post("/progress/phrase-repeat",             authenticateToken, phraseRepeatLimiter, recordPhraseRepeat);
router.get("/progress/room",                       authenticateToken, getRoom);
router.get("/progress/room/:userId",               authenticateToken, getPlayerRoom);
router.post("/progress/room/purchase",             authenticateToken, purchaseItem);
router.post("/progress/room/equip",                authenticateToken, equipItem);
router.patch("/progress/room/lights",               authenticateToken, toggleRoomLights);
router.patch("/progress/room/placement",             authenticateToken, updateRoomPlacement);
// Dream School. Registered before "/progress/:difficulty" below, which is a
// catch-all that would otherwise swallow every one of these. Within the group,
// "school/catalog" must precede "school/:userId" or Express matches the
// literal path as a user id.
router.get("/progress/school",                     authenticateToken, getSchool);
router.get("/progress/school/catalog",             authenticateToken, getSchoolCatalog);
router.get("/progress/school/:userId",             authenticateToken, getPlayerSchool);
router.post("/progress/school/rooms",              authenticateToken, buyRoom);
router.post("/progress/school/payroll",            authenticateToken, paySchoolPayroll);
router.patch("/progress/school/look",              authenticateToken, setSchoolLook);
router.post("/progress/school/exterior",          authenticateToken, buyExteriorStyle);
router.patch("/progress/school/name",             authenticateToken, setSchoolName);

// The penguin's house (also before the "/progress/:difficulty" catch-all).
router.get("/progress/house",                      authenticateToken, getHouse);
router.post("/progress/house/items",               authenticateToken, buyHouseItem);
router.put("/progress/house/layout",               authenticateToken, saveHouseLayout);
router.post("/progress/house/churn",               authenticateToken, churn);
router.post("/progress/house/feed",                authenticateToken, feed);
router.post("/progress/house/drink",               authenticateToken, drinkGlass);
router.post("/progress/house/fire",                authenticateToken, stokeFire);
router.get("/progress/penguin",                    authenticateToken, getPenguin);
router.post("/progress/penguin/items",             authenticateToken, buyWardrobeItem);
router.put("/progress/penguin/look",               authenticateToken, setPenguinLook);

router.get("/progress/character",                  authenticateToken, getCharacter);
router.post("/progress/character/purchase",        authenticateToken, purchaseCharacterItem);
router.post("/progress/character/equip",           authenticateToken, equipCharacterItem);
router.patch("/progress/character/skin-tone",      authenticateToken, setSkinTone);
router.put("/progress/character/look",             authenticateToken, setCharacterLook);
router.get("/progress/:difficulty",                authenticateToken, getProgress);

export default router;
// routes/progress.routes.ts
import { Router } from "express";
import { buyHouseItem, buyShopItem, churn, drinkGlass, eatIceCream, feed, getHouse, placeShopItem, saveHouseLayout, setRoomLook, stokeFire } from "../controllers/house.controller.js";
import { buyWardrobeItem, getPenguin, setPenguinLook } from "../controllers/penguin.controller.js";
import { authed } from "../helpers/authed.js";
import { authenticateToken, optionalAuth } from "../middleware/auth.js";
import {
  publicQuizLimiter,
  phraseRepeatLimiter,
  vocabCompleteLimiter,
  vocabLookupLimiter,
  vocabBookmarkLimiter,
  quizCompleteLimiter,
  migrateGuestLimiter,
  listeningLimiter,
  wordsHeardLimiter,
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
import {
  completeComicQuiz,
  getExperience,
  getPartListening,
  markLevelsNoteSeen,
  recordListening,
  recordRecordingHeard,
  recordSosHeard,
  recordWordsHeard,
} from "../controllers/experience.controller.js";
import { getVocabReview, getVocabStages, submitVocabReview } from "../controllers/vocabReview.controller.js";
import { getGapFill } from "../controllers/gapFill.controller.js";

const router = Router();

// Open to guests, but NOT anonymous. Guests take quizzes before ever signing
// up and these never expose the answer key (see controller comments), so they
// stay outside authenticateToken — but they serve per-part content for any
// story, which makes them the back door around the paywall on
// GET /api/stories/:difficulty/:storyId. optionalAuth identifies the caller
// when a token is present so the controller can refuse a locked part.
router.get("/progress/quiz/:difficulty/:storyId/:partNumber",              optionalAuth, publicQuizLimiter, getQuiz);
router.post("/progress/quiz/:difficulty/:storyId/:partNumber/check-answer", optionalAuth, publicQuizLimiter, checkQuizAnswer);

router.get("/progress/overview",                   authenticateToken, authed(getOverview));
router.get("/progress/story/:difficulty/:storyId", authenticateToken, authed(getStoryProgress));
router.get("/progress/achievements",               authenticateToken, authed(getAchievements));
router.get("/progress/vocab-learned",              authenticateToken, authed(getLearnedWords));
router.get("/progress/vocab-bookmarks",            authenticateToken, authed(getVocabBookmarks));
router.put("/progress/vocab-bookmarks",            authenticateToken, vocabBookmarkLimiter, authed(setVocabBookmark));
// Public: a guest's копилка lives in their browser and is looked up from there.
router.post("/progress/vocab-lookup",              optionalAuth, vocabLookupLimiter, lookupVocab);
// Limiters sit AFTER authenticateToken so they can key by user id — see the
// byUser note in middleware/rateLimit.js.
router.post("/progress/vocab-complete",            authenticateToken, vocabCompleteLimiter, authed(completeVocabQuiz));
// Spaced repetition of the копилка (controllers/vocabReview.controller.js).
router.get("/progress/vocab-review",               authenticateToken, authed(getVocabReview));
router.get("/progress/vocab-stages",               authenticateToken, authed(getVocabStages));
router.post("/progress/vocab-review",              authenticateToken, vocabCompleteLimiter, authed(submitVocabReview));
// Gap-fill of a passed part (controllers/gapFill.controller.js).
router.get("/progress/gap-fill/:difficulty/:storyId/:partNumber", authenticateToken, authed(getGapFill));
router.post("/progress/complete",                  authenticateToken, quizCompleteLimiter, authed(completeLevel));
router.post("/progress/migrate-guest",             authenticateToken, migrateGuestLimiter, authed(migrateGuestProgress));
router.patch("/progress/listening-time",           authenticateToken, authed(syncListeningTime));
router.get("/progress/wallet",                     authenticateToken, authed(getWallet));
router.post("/progress/phrase-repeat",             authenticateToken, phraseRepeatLimiter, authed(recordPhraseRepeat));
// Experience (controllers/experience.controller.ts).
router.get("/progress/experience",                 authenticateToken, authed(getExperience));
router.post("/progress/experience/note-seen",      authenticateToken, authed(markLevelsNoteSeen));
router.get("/progress/listening/:difficulty/:storyId/:partNumber", authenticateToken, authed(getPartListening));
router.post("/progress/listening",                 authenticateToken, listeningLimiter, authed(recordListening));
router.post("/progress/listening/words",           authenticateToken, wordsHeardLimiter, authed(recordWordsHeard));
router.post("/progress/listening/replay",          authenticateToken, quizCompleteLimiter, authed(recordRecordingHeard));
router.post("/progress/listening/sos",             authenticateToken, listeningLimiter, authed(recordSosHeard));
router.post("/progress/comic-quiz",                authenticateToken, quizCompleteLimiter, authed(completeComicQuiz));
router.get("/progress/room",                       authenticateToken, authed(getRoom));
router.get("/progress/room/:userId",               authenticateToken, authed(getPlayerRoom));
router.post("/progress/room/purchase",             authenticateToken, authed(purchaseItem));
router.post("/progress/room/equip",                authenticateToken, authed(equipItem));
router.patch("/progress/room/lights",               authenticateToken, authed(toggleRoomLights));
router.patch("/progress/room/placement",             authenticateToken, authed(updateRoomPlacement));

// The penguin's house (also before the "/progress/:difficulty" catch-all).
router.get("/progress/house",                      authenticateToken, authed(getHouse));
router.post("/progress/house/items",               authenticateToken, authed(buyHouseItem));
router.put("/progress/house/layout",               authenticateToken, authed(saveHouseLayout));
router.put("/progress/house/look",                 authenticateToken, authed(setRoomLook));
router.post("/progress/house/shop",                authenticateToken, authed(buyShopItem));
router.put("/progress/house/placed",               authenticateToken, authed(placeShopItem));
router.post("/progress/house/churn",               authenticateToken, authed(churn));
router.post("/progress/house/feed",                authenticateToken, authed(feed));
router.post("/progress/house/ice-cream",           authenticateToken, authed(eatIceCream));
router.post("/progress/house/drink",               authenticateToken, authed(drinkGlass));
router.post("/progress/house/fire",                authenticateToken, authed(stokeFire));
router.get("/progress/penguin",                    authenticateToken, authed(getPenguin));
router.post("/progress/penguin/items",             authenticateToken, authed(buyWardrobeItem));
router.put("/progress/penguin/look",               authenticateToken, authed(setPenguinLook));

router.get("/progress/character",                  authenticateToken, authed(getCharacter));
router.post("/progress/character/purchase",        authenticateToken, authed(purchaseCharacterItem));
router.post("/progress/character/equip",           authenticateToken, authed(equipCharacterItem));
router.patch("/progress/character/skin-tone",      authenticateToken, authed(setSkinTone));
router.put("/progress/character/look",             authenticateToken, authed(setCharacterLook));
router.get("/progress/:difficulty",                authenticateToken, authed(getProgress));

export default router;
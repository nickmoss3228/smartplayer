import { useTranslation } from "react-i18next";
import { IoSearchOutline } from "react-icons/io5";
import { usePlayerSearch, SEARCH_MIN_LENGTH } from "../modules/players/usePlayerSearch";
import { PlayerListItem } from "../services/profileServices";
import PenguinPortrait from "../components/Penguin/PenguinPortrait";

function PlayerCard({ player }: { player: PlayerListItem }) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-2 bg-white/70 rounded-[3px] p-4 border border-line">
      <div className="relative">
        <PenguinPortrait look={player.penguin} alt={player.nickname} className="w-16 h-16" />
        <span
          title={t(player.online ? "players.online" : "players.offline")}
          className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-white ${
            player.online ? "bg-green-500" : "bg-gray-300"
          }`}
        />
      </div>
      <span className="text-sm font-semibold text-black/80 truncate max-w-full">
        {player.nickname}
      </span>
    </div>
  );
}

const Players = () => {
  const { t } = useTranslation();
  const { query, setQuery, players, loading, error, searched } = usePlayerSearch();

  const showHint = query.trim().length < SEARCH_MIN_LENGTH;
  const showEmpty = !showHint && searched && !loading && !error && players.length === 0;

  return (
    <div className="min-h-dvh pt-(--page-top) pb-10 px-4 bg-room">
      <div className="max-w-xl mx-auto">
        <h1 className="text-[26px] sm:text-[30px] lg:text-4xl font-extrabold tracking-[-0.03em] leading-tight text-black mb-4">
          {t("players.title")}
        </h1>

        <div className="relative mb-6">
          <IoSearchOutline className="w-5 h-5 text-black/30 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("players.searchPlaceholder")}
            className="w-full text-black pl-10 pr-4 py-2.5 rounded-[3px] bg-white border border-line focus:outline-2 focus:outline-offset-2 focus:outline-signal text-sm"
          />
        </div>

        {showHint && (
          <p className="text-center text-black/40 text-sm mt-6">
            {t("players.searchHint")}
          </p>
        )}

        {!showHint && loading && (
          <div className="flex justify-center mt-6">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900" />
          </div>
        )}

        {!showHint && error && (
          <p className="text-center text-black/50 text-sm mt-6">
            {t("players.loadFailed")}
          </p>
        )}

        {showEmpty && (
          <p className="text-center text-black/40 text-sm mt-6">
            {t("players.noResults")}
          </p>
        )}

        {!showHint && !loading && !error && players.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {players.map((player) => (
              <PlayerCard key={player.id} player={player} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Players;

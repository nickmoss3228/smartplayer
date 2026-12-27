// auth/Dashboard/ProfileHeader.tsx
//
// The top of the Dashboard: who you are. The portrait is a photo of your
// penguin (his wardrobe is off for now); the name is changed from «Аккаунт» below.
import React from "react";
import { usePenguin } from "../../context/PenguinContext";
import { useExperience } from "../../context/ExperienceContext";
import PenguinPortrait from "../../components/Penguin/PenguinPortrait";

interface ProfileHeaderProps {
  name: string;
  email?: string | null;
}

const ProfileHeader: React.FC<ProfileHeaderProps> = ({ name, email }) => {
  const { look } = usePenguin();
  const { xp, info } = useExperience();

  return (
    <div className="flex items-center gap-4">
      <div className="w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] rounded-full ring-2 ring-black/10 overflow-hidden flex-shrink-0">
        <PenguinPortrait look={look} level={xp === null ? undefined : info.level} className="w-full h-full" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="m-0 text-lg sm:text-xl font-extrabold text-ink break-words">{name}</p>
        {email && <p className="m-0 mt-0.5 text-[13px] text-dim truncate">{email}</p>}
      </div>
    </div>
  );
};

export default ProfileHeader;

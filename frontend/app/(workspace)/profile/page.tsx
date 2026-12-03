import { type ReactNode } from 'react';

export default function ProfilePage({ nasSettings }: { nasSettings: ReactNode }) {
  return (
    <>
      <div className="page-heading">
        <h1>프로필</h1>
      </div>
      {nasSettings}
    </>
  );
}

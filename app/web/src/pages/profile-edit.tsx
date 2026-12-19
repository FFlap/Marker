import { useNavigate, useRouter } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/page";
import { ProfileForm } from "@/components/profile-form";
import { useToast } from "@/components/ui/toast";

export function ProfileEditPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <PageHeader
        title="Edit profile"
        back="always"
        backFallback="/profile"
        width="reading"
      />
      <Page width="reading">
        <div className="pt-2">
          <ProfileForm
            onSaved={() => {
              toast.show("Profile saved");
              if (router.history.canGoBack()) router.history.back();
              else void navigate({ to: "/profile" });
            }}
          />
        </div>
      </Page>
    </>
  );
}

import { DoctorForm } from "@/components/DoctorForm";
import { PageHeader, Section } from "@/components/ui";

export default function NewDoctor() {
  return (
    <>
      <PageHeader title="Add doctor" sub="After creating, you'll set up pricing, hours, their calendar and login." />
      <Section title="Doctor details"><DoctorForm /></Section>
    </>
  );
}

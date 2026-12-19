import { DoctorForm } from "@/components/DoctorForm";
import { PageHeader, Section } from "@/components/ui";

export default function NewDoctor() {
  return (
    <>
      <PageHeader title="Add doctor" sub="Fill in the details and the first consultation. We create their calendar and email their login invite for you." />
      <Section title="Doctor details"><DoctorForm /></Section>
    </>
  );
}

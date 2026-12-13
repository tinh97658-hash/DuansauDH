import { ServiceUnavailableException } from "@nestjs/common";
import { StudentsService } from "../../src/students/students.service.js";

describe("Forgot password without SMTP", () => {
  it("refuses before looking up the account so no reset token is stored or account existence revealed", async () => {
    const repo = { findByEmail: jest.fn() };
    const send = jest.fn();
    const service = new StudentsService(repo as any, { send, isConfigured: () => false } as any, {} as any, {} as any);

    await expect(service.forgotPassword("learner@example.invalid", "https://app.example.invalid"))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(repo.findByEmail).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

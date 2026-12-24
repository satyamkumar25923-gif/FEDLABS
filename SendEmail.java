import com.resend.Resend;
import com.resend.core.exception.ResendException;
import com.resend.services.emails.model.CreateEmailOptions;
import com.resend.services.emails.model.CreateEmailResponse;

public class SendEmail {
    public static void main(String[] args) throws ResendException {
        Resend resend = new Resend("re_xxxxxxxxx");

        CreateEmailOptions params = CreateEmailOptions.builder()
                .from("onboarding@resend.dev")
                .to("recipient@example.com")
                .subject("Hello World")
                .html("<strong>It works!</strong>")
                .build();

        CreateEmailResponse email = resend.emails().send(params);
        System.out.println("Email sent: " + email.getId());
    }
}
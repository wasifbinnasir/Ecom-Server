import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private transporter;

  constructor(){
    this.transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER || "wasifbinnasir@gmail.com",
      pass: process.env.EMAIL_PASS || "zftj wfbp gzxr eapo",
    },
  });
  }

  async sendOtpEmail(to: string, otp: string) {
    await this.transporter.sendMail({
      from: `"E-Commerce" <${process.env.EMAIL_USER || "wasifbinnasir@gmail.com"}>`,
      to,
      subject: 'Your OTP Verification Code',
      text: `Your OTP code is ${otp}. It will expire in 5 minutes.`,
      html: `<p>Your OTP code is <b>${otp}</b></p><p>It will expire in 5 minutes.</p>`,
    });
  }
}

import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("users")
export class User {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  username!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  password!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  email!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  role!: string;

  @Column({ type: "bigint", nullable: true })
  organizationId!: number | null;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_Creator!: string;

  @CreateDateColumn({ type: "datetime" })
  FGC_CreateDate!: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_LastModifier!: string;

  @UpdateDateColumn({ type: "datetime" })
  FGC_LastModifyDate!: Date;

  @Column({ type: "timestamp", default: null })
  FGC_Rowversion!: Buffer;
}

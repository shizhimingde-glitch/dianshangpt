import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("organizations")
export class Organization {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 200 })
  name!: string;

  @Column({ type: "bigint", nullable: true })
  parentId!: number | null;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  description!: string;

  @Column({ type: "int", default: 0 })
  sortOrder!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_Creator!: string;

  @CreateDateColumn({ type: "datetime" })
  FGC_CreateDate!: Date;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  FGC_LastModifier!: string;

  @UpdateDateColumn({ type: "datetime" })
  FGC_LastModifyDate!: Date;
}
